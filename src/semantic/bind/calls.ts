// Calls and indexes ([MS-VBAL] 5.6.13, 5.4.2.2): decides whether `target(args)` is a procedure
// call, a library call, an array index, a run-time member or a default member, and matches the
// arguments of compiled procedures and library functions to their parameters.
import { isStaticallyTyped, typedLengthVt, type BoundLookup } from '../operands';
import type { Argument, Expression, Statement } from '../../lang/index';
import type { ArgumentPassing, Binding, BoundArgument, CallSite, Invocation } from '../bindings';
import type { LibraryFunction } from '../library/index';
import type { BoundProcedure, PropertyGroup } from '../procedure';
import type { ParamSymbol } from '../symbols';
import { VARIANT, type StaticType } from '../types';
import { checkSubscripts } from './array-checks';
import { checkVariantValue } from './checks';
import type { BindContext } from './context';
import type { ExpressionBinder } from './expressions';
import { bindArgument, isReference, referenceTarget } from './references';
import { checkGivenOnce, checkIndexNames, namedRequired } from './named-arguments';
import { checkMemberArguments } from './name-checks';
import { bindName, bindingType } from './names';
import { checkLibraryCall } from './value-checks';

/**
 * Binds `target(args)` (a `CallOrIndex` node, a call statement, or a bare name or member that
 * calls a procedure) and records the invocation on `node`. Returns the result type.
 */
export function bindInvocation(
	binder: ExpressionBinder,
	node: Expression | Statement,
	target: Expression,
	args: readonly Argument[],
	isStatement: boolean,
	/** `target(args) = value`: a property without a Get is matched by its other parameters. */
	isTarget = false,
): StaticType {
	const ctx = binder.ctx;
	let b: Binding | undefined;
	let targetType: StaticType = VARIANT;
	if (target !== node) {
		if (target.kind === 'Name') {
			b = bindName(ctx, target, isStatement ? 'call' : 'callee', node.kind === 'CallOrIndex');
			targetType = ctx.type(target, bindingType(b));
		} else targetType = binder.bind(target, 'callee');
		ctx.type(target, targetType);
	}
	b ??= ctx.table.bindings.get(target);
	checkSubscripts(ctx, target, targetType, args.length, isStatement);
	checkMemberArguments(ctx, b, args.length, target);
	const invocation = decide(
		binder,
		b,
		target,
		targetType,
		args,
		node.kind === 'CallOrIndex',
		isTarget,
	);
	ctx.invoke(node, invocation);
	checkIndexNames(ctx, invocation, args);
	if (invocation.kind === 'call' && invocation.indexResult) {
		for (const a of args) if (a.value) binder.value(a.value);
		return VARIANT;
	}
	if (invocation.kind === 'call' || invocation.kind === 'library') {
		bindSite(binder, invocation.site, args);
		if (invocation.kind === 'call') return invocation.group.reader?.returnType ?? VARIANT;
		checkLibraryCall(ctx, invocation.entry, invocation.site);
		const facts = libraryFacts(ctx, invocation);
		if (facts) ctx.invoke(node, { ...invocation, ...facts });
		return invocation.entry.returns;
	}
	for (const a of args)
		if (a.value) {
			if (invocation.kind === 'index') binder.value(a.value);
			else checkVariantValue(ctx, a.value, binder.objectValue(a.value));
		}
	if (invocation.kind === 'index') return invocation.elementType;
	if (invocation.kind === 'dynamic' && invocation.whole) return targetType;
	// A late-bound member receives its arguments by reference: it may write a variable passed.
	for (const a of args)
		if (a.value && isReference(binder, a.value))
			binder.markWrite(referenceTarget(binder, a.value), 'byref');
	return VARIANT;
}

function decide(
	binder: ExpressionBinder,
	b: Binding | undefined,
	target: Expression,
	targetType: StaticType,
	args: readonly Argument[],
	indexable: boolean,
	isTarget: boolean,
): Invocation {
	const ctx = binder.ctx;
	switch (b?.kind) {
		case 'procedure': {
			const proc = b.group.reader ?? b.group.any;
			if (indexable && b.group.reader && proc.params.length === 0 && args.length > 0)
				return { kind: 'call', group: b.group, site: { params: [], rest: [] }, indexResult: true };
			if (!b.group.reader && !isTarget && !ctx.module.basic) {
				ctx.report('write-only-property', target.span, b.group.name);
				return { kind: 'dynamic' };
			}
			// `P(1) = x` where P has no Property Get: the value is the accessor's last argument.
			const site = matchArgs(binder, proc.params, args, target, isTarget && !b.group.reader);
			return { kind: 'call', group: b.group, site };
		}
		case 'declare':
			return { kind: 'declare', symbol: b.symbol };
		case 'libraryFunction':
			if (ctx.procedure) ctx.procedure.facts.library.add(b.entry);
			if (b.entry.async) ctx.dynamic();
			return {
				kind: 'library',
				entry: b.entry,
				site: matchLibrary(binder, b.entry, args, target),
				...(b.entry.name === 'Array' || b.entry.name === 'DimArray'
					? { arrayBase: target.kind === 'MemberAccess' ? 0 : ctx.module.options.base }
					: {}),
			};
		case 'member':
			// `obj!key(args)` indexes what the default member returned for the key.
			if (b.dictionary) {
				ctx.dynamic();
				return { kind: 'dynamic' };
			}
			return { kind: 'member', name: b.name };
		case 'dynamic':
			return { kind: 'member', name: b.name };
		case 'errMember':
		case 'debugMember':
			return { kind: 'member', name: b.name };
		default:
			if (targetType.kind === 'array' && args.length === 0 && indexable)
				return { kind: 'dynamic', whole: true };
			if (targetType.kind === 'array' && args.length > 0)
				return { kind: 'index', elementType: targetType.element };
			if (targetType.kind === 'object' || targetType.kind === 'variant') ctx.dynamic();
			return { kind: 'dynamic' };
	}
}

const omitted = (a: Argument | undefined): boolean => !a || a.value === null;

/** Matches arguments to a compiled procedure's parameters, reporting VBA's compile errors. */
export function matchArgs(
	binder: ExpressionBinder,
	params: readonly ParamSymbol[],
	args: readonly Argument[],
	at: Expression,
	dropLast = false,
): CallSite {
	const ctx = binder.ctx;
	const list = dropLast ? params.slice(0, -1) : params;
	const paramArray = list.at(-1)?.paramArray ? list.length - 1 : -1;
	const slots: (BoundArgument | null)[] = (paramArray >= 0 ? list.slice(0, -1) : list).map(
		() => null,
	);
	const rest: (Expression | null)[] = [];
	const restPassing: ArgumentPassing[] = [];
	let position = 0;
	const named = paramArray >= 0 && !ctx.module.basic ? args.find((a) => a.name)?.name : undefined;
	if (named) {
		ctx.report('param-array-named-arguments', named.span);
		return { params: slots, rest };
	}
	for (const a of args) {
		if (a.name) {
			const i = list.findIndex((p) => p.name.toLowerCase() === a.name?.name.toLowerCase());
			if (i < 0 || i === paramArray) {
				ctx.report('named-argument-not-found', a.name.span, a.name.name);
				continue;
			}
			checkGivenOnce(ctx, slots[i], a.name);
			slots[i] = bindArgument(binder, list[i] as ParamSymbol, a.value);
			continue;
		}
		if (paramArray >= 0 && position >= paramArray) {
			const byRef = a.value !== null && restIsReference(binder, a.value);
			rest.push(byRef ? referenceTarget(binder, a.value as Expression) : a.value);
			restPassing.push(byRef ? 'ref' : 'temp');
			position++;
			continue;
		}
		const p = list[position];
		if (!p) {
			ctx.report('wrong-number-of-arguments', a.span);
			break;
		}
		slots[position] = omitted(a) ? null : bindArgument(binder, p, a.value);
		position++;
	}
	list.forEach((p, i) => {
		if (!p.optional && !p.paramArray && slots[i] === null && i < slots.length)
			ctx.report('argument-not-optional', at.span, p.name);
	});
	return { params: slots, rest, ...(rest.length > 0 ? { restPassing } : {}) };
}

/** A variable in a ParamArray's place is passed by reference, as each other ByRef argument is. */
function restIsReference(binder: ExpressionBinder, e: Expression): boolean {
	checkVariantValue(binder.ctx, e, binder.objectValue(e));
	if (!isReference(binder, e)) return false;
	binder.markWrite(referenceTarget(binder, e), 'byref');
	return true;
}

/** Matches arguments to a library function; every argument is passed by value. */
function matchLibrary(
	binder: ExpressionBinder,
	entry: LibraryFunction,
	args: readonly Argument[],
	at: Expression,
): CallSite {
	const ctx = binder.ctx;
	if (entry.name === 'Load' || entry.name === 'Unload') {
		const first = args[0];
		if (!first?.value) ctx.report('argument-not-optional', at.span, 'Object');
		if (args[1]) ctx.report('wrong-number-of-arguments', args[1].span, entry.name);
		if (first?.name) ctx.report('named-argument-not-found', first.name.span, first.name.name);
		if (first?.value) binder.objectValue(first.value);
		return { params: [{ expression: first?.value ?? null, passing: 'value' }], rest: [] };
	}
	const n = entry.params.length;
	const fixed = entry.paramArray ? n - 1 : n;
	const slots: (BoundArgument | null)[] = entry.params.slice(0, fixed).map(() => null);
	const rest: (Expression | null)[] = [];
	const positional = args.filter((a) => !a.name);
	const shift =
		entry.leadingOptional && positional.length + namedRequired(ctx, entry, args) <= entry.required
			? 1
			: 0;
	let position = shift;
	for (const a of args) {
		if (a.name) {
			const name = a.name.name.toLowerCase();
			// The reference calls the `Due` argument of the financial functions `type`.
			const alias = name === 'type' ? 'due' : name;
			const i = entry.params.findIndex((p) => p.toLowerCase() === alias);
			if (i < 0 || i >= fixed) ctx.report('named-argument-not-found', a.name.span, a.name.name);
			else {
				checkGivenOnce(ctx, slots[i], a.name);
				slots[i] = arg(binder, entry, a.value);
			}
			continue;
		}
		if (position >= fixed) {
			// An omitted argument keeps its place, as in a ParamArray of the project's own.
			if (entry.paramArray && (a.value || entry.name !== 'DimArray')) rest.push(a.value);
			else if (entry.name === 'DimArray') ctx.report('argument-not-optional', a.span, entry.name);
			else if (!entry.paramArray) ctx.report('wrong-number-of-arguments', a.span, entry.name);
			if (a.value) argument(binder, entry, a.value);
			position++;
			continue;
		}
		slots[position] = omitted(a) ? null : arg(binder, entry, a.value);
		position++;
	}
	const given = slots.filter((s) => s !== null).length + rest.length;
	// The required parameters follow an optional first one (InStr's Start).
	const first = entry.leadingOptional ? 1 : 0;
	const required = Math.min(entry.required + first, fixed);
	for (let i = first; i < required; i++)
		if (slots[i] === null && (given < entry.required || !ctx.module.basic)) {
			ctx.report('argument-not-optional', at.span, entry.params[i]);
			break;
		}
	return { params: slots, rest };
}

/** The library functions that take a record's storage rather than its value. */
const TAKES_RECORD = new Set(['Len', 'LenB', 'VarPtr', 'LBound', 'UBound']);

function argument(binder: ExpressionBinder, entry: LibraryFunction, e: Expression): void {
	const type = binder.value(e);
	if (!TAKES_RECORD.has(entry.name)) checkVariantValue(binder.ctx, e, type);
}

const arg = (
	binder: ExpressionBinder,
	entry: LibraryFunction,
	e: Expression | null,
): BoundArgument | null => {
	if (!e) return null;
	argument(binder, entry, e);
	return { expression: e, passing: 'value' };
};

/** Binds the arguments already matched into a site (their expressions were bound by `bound`). */
function bindSite(binder: ExpressionBinder, site: CallSite, args: readonly Argument[]): void {
	for (const e of site.rest) if (e && !binder.ctx.table.types.has(e)) binder.objectValue(e);
	void args;
}

/** Binds an assignment to a Property Let/Set with arguments (`Foo(1) = x`, `Module2.P(i) = x`). */
export function propertySite(
	binder: ExpressionBinder,
	group: PropertyGroup,
	assignment: 'Let' | 'Set',
	args: readonly Argument[],
	at: Expression,
): CallSite | null {
	const proc: BoundProcedure | null = assignment === 'Set' ? group.set : group.let;
	if (!proc) return null;
	return matchArgs(binder, proc.params, args, at, true);
}

/**
 * An assignment to a Function or Property Get that has no Let or Set of its own, when what it
 * returns may be an object: that object's default member takes the value, with the arguments a
 * procedure without parameters does not take. Null when the editor refuses the assignment.
 */
export function throughResult(
	binder: ExpressionBinder,
	group: PropertyGroup,
	assignment: 'Let' | 'Set',
	args: readonly Argument[],
	at: Expression,
): Invocation | null {
	const reader = group.reader;
	const type = reader?.returnType;
	if (!reader || reader.kind === 'Sub' || (type && type.kind !== 'variant' && type.kind !== 'object')) return null;
	if (reader.params.length === 0 && args.length > 0)
		return { kind: 'call', group, site: { params: [], rest: [] }, indexResult: true };
	if (assignment === 'Set') return null;
	return {
		kind: 'call',
		group,
		site: matchArgs(binder, reader.params, args, at),
		throughResult: true,
	};
}

/** Facts of a library call that depend on its first argument's type (typed Len, conversions). */
function libraryFacts(
	ctx: BindContext,
	invocation: Extract<Invocation, { kind: 'library' }>,
): { typedLength?: number; typedArgument?: boolean } | null {
	const first = invocation.site.params[0]?.expression ?? undefined;
	if (!first) return null;
	const model: BoundLookup = {
		binding: (e) => ctx.table.bindings.get(e),
		typeOf: (e) => ctx.table.types.get(e) ?? VARIANT,
	};
	if (invocation.entry.convention === 'conversion')
		return isStaticallyTyped(model, first) ? { typedArgument: true } : null;
	const sized = typedLengthVt(model, invocation.entry.name, first);
	return sized === null ? null : { typedLength: sized };
}
