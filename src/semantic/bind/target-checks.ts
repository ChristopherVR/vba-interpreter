// What may stand where a statement needs a variable ([MS-VBAL] 5.4.2.3, 5.4.3.5 to 5.4.3.7, 5.4.5):
// loop counters, the targets of Input #, Get, LSet, RSet and Mid, and what `=` assigns to. Properties
// and members bound at run time are left to run time.
import type { Expression, Statement } from '../../lang/index';
import type { UdtSymbol } from '../symbols';
import type { StaticType } from '../types';
import { isStorage } from './array-checks';
import type { BindContext } from './context';
import { mayBeControl } from './name-checks';

/** An operator, a literal, a constant or the result of a function: nothing to store into. */
function isNoVariable(ctx: BindContext, e: Expression): boolean {
	switch (e.kind) {
		case 'NumberLiteral':
		case 'StringLiteral':
		case 'DateLiteral':
		case 'BooleanLiteral':
		case 'NothingLiteral':
		case 'EmptyLiteral':
		case 'NullLiteral':
		case 'Unary':
		case 'Binary':
		case 'Paren':
		case 'New':
		case 'TypeOf':
		case 'AddressOf':
			return true;
		case 'CallOrIndex': {
			const inv = ctx.table.invocations.get(e);
			if (inv?.kind === 'library' || inv?.kind === 'declare') return true;
			// `o(1)` of an object is a call of its default member.
			if (inv?.kind === 'dynamic' && !inv.whole)
				return ctx.table.types.get(e.target)?.kind === 'object';
			return inv?.kind === 'call' && !inv.indexResult && inv.group.method !== null;
		}
		case 'Name':
		case 'MemberAccess': {
			const b = ctx.table.bindings.get(e);
			if (mayBeControl(ctx, b)) return false;
			// A member reached through an object is a call, even when it is a public variable.
			if (b?.kind === 'member') return !b.dictionary;
			if (b?.kind === 'procedure' && b.receiver === 'object') return true;
			return (
				b?.kind === 'const' ||
				b?.kind === 'enumMember' ||
				b?.kind === 'libraryConstant' ||
				b?.kind === 'libraryFunction' ||
				b?.kind === 'declare' ||
				(b?.kind === 'procedure' && b.group.method !== null)
			);
		}
		default:
			return false;
	}
}

/** Reports a target that is no variable; true when it was reported (or is a reported constant). */
export function checkVariableTarget(ctx: BindContext, e: Expression): boolean {
	if (ctx.module.basic || !isNoVariable(ctx, e)) return false;
	const kind = ctx.table.bindings.get(e)?.kind;
	// `checkTarget` has reported a constant as the target of For, LSet, RSet and Mid.
	if (kind !== 'const' && kind !== 'enumMember' && kind !== 'libraryConstant')
		ctx.report('variable-required', e.span);
	return true;
}

/** The class of the project `e.Name` finds its member in, null when only run time knows. */
export function classOf(ctx: BindContext, e: Expression): string | null {
	if (e.kind !== 'MemberAccess') return null;
	const type = e.object ? ctx.table.types.get(e.object) : ctx.withStack.at(-1)?.subjectType;
	return type?.kind === 'object' ? type.classModule : null;
}

/** The public variable an early-bound `object.Name` reaches in a class of the project. */
function fieldOf(ctx: BindContext, e: Expression): StaticType | undefined {
	if (e.kind !== 'MemberAccess') return undefined;
	const b = ctx.table.bindings.get(e);
	const of = b?.kind === 'member' ? classOf(ctx, e) : null;
	if (b?.kind !== 'member' || !of) return undefined;
	const owner = ctx.scope.project.module(of);
	const name = b.name.toLowerCase();
	return owner?.variables.find((v) => v.isPublic && v.name.toLowerCase() === name)?.type;
}

/** `Set o = 5` and `Set o.Field = 5`: a value whose type is known to be no object. */
export function checkSetValue(
	ctx: BindContext,
	target: Expression,
	type: StaticType,
	value: StaticType,
): void {
	if (ctx.module.basic || value.kind !== 'scalar') return;
	if (fieldOf(ctx, target)?.kind === 'object') ctx.report('object-required', target.span);
	else if (type.kind === 'object' && isStorage(ctx.table.bindings.get(target)))
		ctx.report('type-mismatch', target.span);
}

/** `o.Items(1) = 5` where Items is a public variable As Collection, whose Item takes no value. */
export function checkCollectionStore(ctx: BindContext, target: Expression): void {
	if (ctx.module.basic || target.kind !== 'CallOrIndex' || target.args.length === 0) return;
	const type = fieldOf(ctx, target.target);
	if (type?.kind === 'object' && type.className?.toLowerCase() === 'collection')
		ctx.report('wrong-number-of-arguments', target.span);
}

/** Functions of the library whose result is a number although the catalogue leaves it open. */
const RETURNS_NUMBER: ReadonlySet<string> = new Set(['Len', 'LenB']);

/** `Len("a") = 5`: the result of a library function takes no value unless it may be an object. */
export function checkFunctionTarget(ctx: BindContext, target: Expression): void {
	if (ctx.module.basic) return;
	const b = ctx.table.bindings.get(target);
	const inv = ctx.table.invocations.get(target);
	const entry =
		b?.kind === 'libraryFunction' ? b.entry : inv?.kind === 'library' ? inv.entry : undefined;
	if (!entry || entry.setter !== null || mayBeControl(ctx, b)) return;
	if (b?.kind === 'libraryFunction' && entry.required > 0)
		ctx.report('argument-not-optional', target.span, entry.params[0]);
	else if (entry.returns.kind === 'scalar' || RETURNS_NUMBER.has(entry.name))
		ctx.report('function-call-target', target.span);
}

/** The counter of `For`: no element of an array, no Boolean, no call. */
export function checkCounter(ctx: BindContext, counter: Expression): void {
	if (ctx.module.basic || checkVariableTarget(ctx, counter)) return;
	if (counter.kind === 'CallOrIndex' && ctx.table.invocations.get(counter)?.kind === 'index')
		ctx.report('variable-required', counter.span);
}

/**
 * Opens a loop with its control variable, which no loop of the same kind around it may use. The
 * caller pops `ctx.loopVariables` after the body.
 */
export function openLoop(ctx: BindContext, kind: 'For' | 'ForEach', variable: Expression): void {
	const b = ctx.table.bindings.get(variable);
	const symbol =
		variable.kind === 'Name' && b && isStorage(b) && 'symbol' in b ? b.symbol.id : null;
	if (
		symbol !== null &&
		!ctx.module.basic &&
		ctx.loopVariables.some((open) => open.symbol === symbol && open.kind === kind)
	)
		ctx.report('for-control-in-use', variable.span);
	ctx.loopVariables.push({ kind, symbol });
}

/** Whether a record has a field that is a pointer in memory, in a nested record or array too. */
function holdsReference(udt: UdtSymbol, seen = new Set<UdtSymbol>()): boolean {
	if (seen.has(udt)) return false;
	seen.add(udt);
	const pointer = (t: StaticType): boolean => {
		switch (t.kind) {
			case 'scalar':
				return t.name === 'String' && t.fixedLength === null;
			case 'array':
				return !t.fixed || pointer(t.element);
			case 'udt':
				return holdsReference(t.udt, seen);
			default:
				return true;
		}
	};
	return udt.fields.some((f) => pointer(f.type));
}

/** `LSet record = value`: a record of the same type, or both without references (as in Excel). */
function checkRecordValue(ctx: BindContext, target: UdtSymbol, value: Expression): void {
	const type = ctx.table.types.get(value);
	// A host may stand an object for a record.
	if (!type || (type.kind === 'object' && !type.classModule)) return;
	if (type.kind === 'udt') {
		if (type.udt === target || !(holdsReference(target) || holdsReference(type.udt))) return;
	}
	ctx.report('type-mismatch', value.span);
}

/** The target of `LSet` (a String or a record) and `RSet` (a String). */
export function checkAlignTarget(
	ctx: BindContext,
	statement: 'LSet' | 'RSet',
	target: Expression,
	type: StaticType,
	value?: Expression,
): void {
	if (ctx.module.basic) {
		if (statement === 'RSet' && type.kind === 'udt') ctx.report('type-mismatch', target.span);
		return;
	}
	if (checkVariableTarget(ctx, target)) return;
	if (type.kind === 'variant' || (type.kind === 'scalar' && type.name === 'String')) return;
	if (type.kind === 'udt' && statement === 'LSet') {
		if (value) checkRecordValue(ctx, type.udt, value);
		return;
	}
	// An object that the host knows may stand for a record, or be written by its default member.
	if (type.kind === 'object' && !type.classModule) return;
	const element = ctx.table.invocations.get(target)?.kind === 'index';
	if (!element && !isStorage(ctx.table.bindings.get(target))) return;
	ctx.report(statement === 'LSet' ? 'lset-target' : 'rset-target', target.span);
}

/** `Open ... For Input Access Write`: the access the mode leaves no room for. */
const ACCESS = { Input: 'Read', Output: 'Write', Append: 'Write' } as const;

/** `For Append Access Read Write`: the reference pages disagree, so it is left to run time. */
const appendsWithRead = (s: { mode: string | null; access: string | null }): boolean =>
	s.mode === 'Append' && s.access === 'ReadWrite';

/** The Access clause of `Open`, and the variables `Get`, `Input #` and `Line Input #` fill. */
export function checkFileStatement(ctx: BindContext, s: Statement): void {
	if (ctx.module.basic) return;
	switch (s.kind) {
		case 'Open': {
			const only = s.mode && s.mode in ACCESS ? ACCESS[s.mode as keyof typeof ACCESS] : null;
			if (only && s.access && s.access !== only && !appendsWithRead(s))
				ctx.report('invalid-access-mode', s.span);
			return;
		}
		case 'Get':
			checkFilled(ctx, s.target);
			return;
		case 'LineInput':
			if (checkFilled(ctx, s.target)) return;
			checkLineTarget(ctx, s.target);
			return;
		case 'Input':
			for (const target of s.targets) {
				if (checkFilled(ctx, target) || !isStorage(ctx.table.bindings.get(target))) continue;
				const type = ctx.table.types.get(target);
				if (type?.kind === 'array' || type?.kind === 'object')
					ctx.report('type-mismatch', target.span);
			}
			return;
		default:
	}
}

function checkFilled(ctx: BindContext, target: Expression): boolean {
	if (!isNoVariable(ctx, target)) return false;
	ctx.report('variable-required', target.span);
	return true;
}

/** `Line Input #` reads into a String or a Variant. */
function checkLineTarget(ctx: BindContext, target: Expression): void {
	const type = ctx.table.types.get(target);
	if (!type || type.kind === 'variant' || (type.kind === 'scalar' && type.name === 'String'))
		return;
	const element = ctx.table.invocations.get(target)?.kind === 'index';
	if (element || isStorage(ctx.table.bindings.get(target)))
		ctx.report('type-mismatch', target.span);
}
