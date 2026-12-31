// The whole-number type VBA gives an expression that the binder knows only as a Variant. It decides
// where arithmetic overflows: `W * H` of two constants without a type is an Integer and raises error
// 6 in Excel, and so does `Len(s) * 1000000000`. A comparison does not go by this.
import type { Expression } from '../lang/index';
import type { Invocation } from './bindings';
import { typedLengthVt, type BoundLookup } from './operands';
import { scalarType, type ScalarType } from './types';

/** What the types of whole numbers are read from (a `BoundProgram`). */
export interface WholeNumberLookup extends BoundLookup {
	invocation(node: Expression): Invocation | undefined;
}

type Library = Extract<Invocation, { readonly kind: 'library' }>;

const INTEGER = scalarType('Integer');
const LONG = scalarType('Long');
/** Long constants and enums refer to one another at most this deep. */
const MAX_DEPTH = 128;

/** By how much they hold. */
const RANK = ['Boolean', 'Byte', 'Integer', 'Long'];
const SAME = new Set(['+', '-', '*', '\\', 'Mod', 'And', 'Or', 'Xor', 'Eqv', 'Imp']);

/** Functions that always give the type, however they are called. */
const ALWAYS: ReadonlyMap<string, ScalarType> = new Map([
	['InStrRev', LONG],
	['FreeFile', INTEGER],
]);
/** Functions that give the type when these arguments are no Variants, and a Variant otherwise. */
const OF_TYPED: ReadonlyMap<string, { readonly type: ScalarType; readonly of: readonly number[] }> =
	new Map([
		['Len', { type: LONG, of: [0] }],
		['LenB', { type: LONG, of: [0] }],
		['InStr', { type: LONG, of: [1, 2] }],
		['InStrB', { type: LONG, of: [1, 2] }],
		['StrComp', { type: INTEGER, of: [0, 1] }],
	]);
/** Functions that give the type of their argument. */
const OF_ARGUMENT = new Set(['Abs', 'Int', 'Fix']);
const ERR_NUMBERS = new Set(['number', 'helpcontext', 'lastdllerror']);

/** The type, or undefined where VBA works with a Variant or with something other than whole numbers. */
export function wholeNumberType(
	model: WholeNumberLookup,
	e: Expression,
	depth = 0,
): ScalarType | undefined {
	if (depth > MAX_DEPTH) return undefined;
	const type = model.typeOf(e);
	if (type.kind === 'scalar') return RANK.includes(type.name) ? type : undefined;
	if (type.kind !== 'variant') return undefined;
	switch (e.kind) {
		case 'Paren':
			return wholeNumberType(model, e.expression, depth + 1);
		case 'Unary':
			return wholeNumberType(model, e.operand, depth + 1);
		case 'Binary': {
			if (!SAME.has(e.operator)) return undefined;
			const left = wholeNumberType(model, e.left, depth + 1);
			const right = left && wholeNumberType(model, e.right, depth + 1);
			if (!left || !right) return undefined;
			const wide = Math.max(RANK.indexOf(left.name), RANK.indexOf(right.name));
			// (Two Booleans or Bytes have results of their own.)
			return wide < 2 ? undefined : wide === 2 ? INTEGER : LONG;
		}
		case 'Name':
		case 'MemberAccess':
		case 'CallOrIndex': {
			const b = e.kind === 'CallOrIndex' ? undefined : model.binding(e);
			if (b?.kind === 'const')
				return b.symbol.type ? undefined : wholeNumberType(model, b.symbol.value, depth + 1);
			if (e.kind === 'MemberAccess' && isLongMember(model, e.object, e.member.name)) return LONG;
			const call = model.invocation(e);
			return call?.kind === 'library' ? resultOf(model, e, call, depth) : undefined;
		}
		default:
			return undefined;
	}
}

/** `Err.Number` and the `Count` of something declared as a Collection. */
function isLongMember(
	model: WholeNumberLookup,
	object: Expression | null,
	member: string,
): boolean {
	const name = member.toLowerCase();
	if (!object) return false;
	if (object.kind === 'Name' && model.binding(object)?.kind === 'libraryObject')
		return object.name.name.toLowerCase() === 'err' && ERR_NUMBERS.has(name);
	const type = model.typeOf(object);
	return (
		name === 'count' &&
		type.kind === 'object' &&
		!type.classModule &&
		/^(vba\.)?collection$/i.test(type.qualifiedName ?? type.className ?? '')
	);
}

function resultOf(
	model: WholeNumberLookup,
	e: Expression,
	{ entry, site }: Library,
	depth: number,
): ScalarType | undefined {
	const always = ALWAYS.get(entry.name);
	if (always) return always;
	// `VBA.Len(s)` is a call like any other and gives a Variant.
	if (e.kind !== 'CallOrIndex' || e.target.kind !== 'Name') return undefined;
	const argument = (i: number) => site.params[i]?.expression;
	// `Len(n)` of a number is the size of its type.
	if (typedLengthVt(model, entry.name, argument(0) ?? undefined) !== null) return INTEGER;
	if (OF_ARGUMENT.has(entry.name)) {
		const of = argument(0);
		const type = of ? wholeNumberType(model, of, depth + 1) : undefined;
		return type?.name === 'Boolean' || type?.name === 'Byte' ? INTEGER : type;
	}
	const typed = OF_TYPED.get(entry.name);
	const isTyped = (i: number): boolean => {
		const of = argument(i);
		return !!of && (isText(model, of) || !!wholeNumberType(model, of, depth + 1));
	};
	return typed?.of.every(isTyped) ? typed.type : undefined;
}

/** Whether a value has a declared type of any kind, or is a constant. */
function isText(model: WholeNumberLookup, e: Expression): boolean {
	if (e.kind === 'Paren') return isText(model, e.expression);
	const b = e.kind === 'Name' || e.kind === 'MemberAccess' ? model.binding(e) : undefined;
	return b?.kind === 'const' || model.typeOf(e).kind === 'scalar';
}
