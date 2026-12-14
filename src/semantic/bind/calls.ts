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
import type { BindContext } from './context';
import type { ExpressionBinder } from './expressions';
import { bindName, bindingType } from './names';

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
	const invocation = decide(binder, b, target, targetType, args, node.kind === 'CallOrIndex');
	ctx.invoke(node, invocation);
	if (invocation.kind === 'call' && invocation.indexResult) {
		for (const a of args) if (a.value) binder.value(a.value);
		return VARIANT;
	}
	if (invocation.kind === 'call' || invocation.kind === 'library') {
		bindSite(binder, invocation.site, args);
		if (invocation.kind === 'call') return invocation.group.reader?.returnType ?? VARIANT;
		const facts = libraryFacts(ctx, invocation);
		if (facts) ctx.invoke(node, { ...invocation, ...facts });
		return invocation.entry.returns;
	}
	for (const a of args)
		if (a.value) {
			if (invocation.kind === 'index') binder.value(a.value);
			else binder.objectValue(a.value);
		}
	if (invocation.kind === 'index') return invocation.elementType;
	// A late-bound member receives its arguments by reference: it may write a variable passed.
	for (const a of args)
		if (a.value && isReference(binder, a.value)) binder.markWrite(a.value, 'byref');
	return VARIANT;
}

function decide(
	binder: ExpressionBinder,
	b: Binding | undefined,
	target: Expression,
	targetType: StaticType,
	args: readonly Argument[],
	indexable: boolean,
): Invocation {
	const ctx = binder.ctx;
	switch (b?.kind) {
		case 'procedure': {
			const proc = b.group.reader ?? b.group.any;
			if (indexable && b.group.reader && proc.params.length === 0 && args.length > 0)
				return { kind: 'call', group: b.group, site: { params: [], rest: [] }, indexResult: true };
			return { kind: 'call', group: b.group, site: matchArgs(binder, proc.params, args, target) };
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
				...(b.entry.name === 'Array'
					? { arrayBase: target.kind === 'MemberAccess' ? 0 : ctx.module.options.base }
					: {}),
			};
		case 'member':
			return { kind: 'member', name: b.name };
		case 'dynamic':
			return { kind: 'member', name: b.name };
		case 'errMember':
		case 'debugMember':
			return { kind: 'member', name: b.name };
		default:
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
	let position = 0;
	for (const a of args) {
		if (a.name) {
			const i = list.findIndex((p) => p.name.toLowerCase() === a.name?.name.toLowerCase());
			if (i < 0 || i === paramArray) {
				ctx.report('named-argument-not-found', a.name.span, a.name.name);
				continue;
			}
			slots[i] = bound(binder, list[i] as ParamSymbol, a.value);
			continue;
		}
		if (paramArray >= 0 && position >= paramArray) {
			rest.push(a.value);
			position++;
			continue;
		}
		const p = list[position];
		if (!p) {
			ctx.report('wrong-number-of-arguments', a.span);
			break;
		}
		slots[position] = omitted(a) ? null : bound(binder, p, a.value);
		position++;
	}
	list.forEach((p, i) => {
		if (!p.optional && !p.paramArray && slots[i] === null && i < slots.length)
			ctx.report('argument-not-optional', at.span, p.name);
	});
	return { params: slots, rest };
}

/** The passing form of one argument, marking a variable passed ByRef. */
function bound(
	binder: ExpressionBinder,
	p: ParamSymbol,
	e: Expression | null,
): BoundArgument | null {
	if (!e) return null;
	// An object passed to a Variant or Object parameter stays an object; a typed parameter reads
	// its default member.
	if (p.type.kind === 'variant' || p.type.kind === 'object') binder.objectValue(e);
	else binder.value(e);
	let passing: ArgumentPassing = 'value';
	if (p.passing === 'ByRef') passing = isReference(binder, e) ? 'ref' : 'temp';
	if (passing === 'ref') {
		binder.markWrite(e, 'byref');
		checkByRefType(binder, p, e);
	}
	return { expression: e, passing };
}

/** True when an argument names storage the callee can write through: a variable, element or field. */
export function isReference(binder: ExpressionBinder, e: Expression): boolean {
	const t = binder.ctx.table;
	const b = t.bindings.get(e);
	switch (e.kind) {
		case 'Name':
			return (
				b?.kind === 'variable' ||
				b?.kind === 'param' ||
				b?.kind === 'implicit' ||
				b?.kind === 'result' ||
				(b?.kind === 'dynamic' && b.fallback !== null)
			);
		case 'CallOrIndex': {
			const inv = t.invocations.get(e);
			return (inv?.kind === 'index' || inv?.kind === 'dynamic') && isReference(binder, e.target);
		}
		case 'MemberAccess':
			return b?.kind === 'udtField' && (e.object === null || isReference(binder, e.object));
		default:
			return false;
	}
}

function checkByRefType(binder: ExpressionBinder, p: ParamSymbol, e: Expression): void {
	if (e.kind !== 'Name' || p.type.kind === 'variant') return;
	const b = binder.ctx.table.bindings.get(e);
	if (b?.kind !== 'variable' && b?.kind !== 'param' && b?.kind !== 'implicit') return;
	const a = b.symbol.type;
	const mismatch =
		(p.type.kind === 'scalar' && (a.kind !== 'scalar' || a.vt !== p.type.vt)) ||
		(p.type.kind === 'udt' && (a.kind !== 'udt' || a.udt !== p.type.udt)) ||
		(p.type.kind === 'array' && a.kind !== 'array' && a.kind !== 'variant');
	if (mismatch) binder.ctx.report('byref-argument-type-mismatch', e.span, e.name.name);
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
	const shift = entry.leadingOptional && positional.length <= entry.required ? 1 : 0;
	let position = shift;
	for (const a of args) {
		if (a.name) {
			const i = entry.params.findIndex((p) => p.toLowerCase() === a.name?.name.toLowerCase());
			if (i < 0 || i >= fixed) ctx.report('named-argument-not-found', a.name.span, a.name.name);
			else slots[i] = arg(binder, a.value);
			continue;
		}
		if (position >= fixed) {
			if (entry.paramArray && a.value) rest.push(a.value);
			else if (!entry.paramArray) ctx.report('wrong-number-of-arguments', a.span, entry.name);
			if (a.value) binder.value(a.value);
			position++;
			continue;
		}
		slots[position] = omitted(a) ? null : arg(binder, a.value);
		position++;
	}
	const given = slots.filter((s) => s !== null).length + rest.length;
	const required = Math.min(entry.required, fixed);
	for (let i = shift; i < required; i++)
		if (slots[i] === null && given < entry.required) {
			ctx.report('argument-not-optional', at.span, entry.params[i]);
			break;
		}
	return { params: slots, rest };
}

const arg = (binder: ExpressionBinder, e: Expression | null): BoundArgument | null => {
	if (!e) return null;
	binder.value(e);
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
