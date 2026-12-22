// Conditional compilation expressions ([MS-VBAL] 3.4.1). Literals are typed values; constants
// are Variants (an undefined one holds 0), which changes how they compare with strings, as the
// VBA editor shows (`__fixtures__/office-conditional.json`). Strings compare without regard to case.
import type { Expression } from '../ast/expressions';
import type { ConditionalValue } from '../ast/module';
import {
	foldText,
	likeText,
	MAX_CONDITIONAL_TEXT,
	MAX_LIKE_WORK,
	type LikeBudget,
} from './cc-text';

/** A conditional compilation expression that cannot be evaluated. */
export class ConditionalEvalError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ConditionalEvalError';
	}
}

/** A value during evaluation: a constant reference is a Variant, everything else typed. */
interface Value {
	readonly value: ConditionalValue;
	readonly variant: boolean;
}

const typed = (value: ConditionalValue): Value => ({ value, variant: false });
const truth = (value: boolean): Value => typed(value ? -1 : 0);
const mismatch = () => new ConditionalEvalError('Type mismatch');

/** The number a numeric string spells (`" 12 "`, `"1e3"`, `"True"`), or null. */
function numericText(text: string): number | null {
	const trimmed = text.trim();
	if (/^true$/i.test(trimmed)) return -1;
	if (/^false$/i.test(trimmed)) return 0;
	if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?$/.test(trimmed)) return null;
	return Number(trimmed.replace(/[dD]/, 'e'));
}

function toNumber({ value }: Value): number {
	if (typeof value === 'number') return value;
	const number = numericText(value);
	if (number === null) throw mismatch();
	return number;
}

/** Rounds half to even, as `CInt`, `CLng` and `CByte` do (`CInt(2.5)` is 2). */
function roundHalfEven(value: number): number {
	const floor = Math.floor(value);
	const fraction = value - floor;
	if (fraction !== 0.5) return Math.round(value);
	return floor % 2 === 0 ? floor : floor + 1;
}

function toWhole(value: Value, min: number, max: number): number {
	const number = roundHalfEven(toNumber(value));
	if (number < min || number > max) throw new ConditionalEvalError('Overflow');
	return number;
}

const toLong = (value: Value) => toWhole(value, -2_147_483_648, 2_147_483_647);

function toText({ value }: Value): string {
	return typeof value === 'string' ? value : String(value);
}

/** Whether a condition is true: any non-zero number. */
export function isTruthy(value: ConditionalValue): boolean {
	return toNumber(typed(value)) !== 0;
}

const FUNCTIONS: Readonly<Record<string, (value: Value) => ConditionalValue>> = {
	abs: (v) => Math.abs(toNumber(v)),
	sgn: (v) => Math.sign(toNumber(v)),
	int: (v) => Math.floor(toNumber(v)),
	fix: (v) => Math.trunc(toNumber(v)),
	len: (v) => toText(v).length,
	cbool: (v) => (toNumber(v) !== 0 ? -1 : 0),
	cint: (v) => toWhole(v, -32_768, 32_767),
	clng: toLong,
	cbyte: (v) => toWhole(v, 0, 255),
	cdbl: toNumber,
	csng: (v) => Math.fround(toNumber(v)),
	cstr: toText,
};

/**
 * Compares two values by VBA's rules for typed and Variant operands: a String and a Variant
 * compare as text (`Undefined = ""` is false: the Variant reads "0"); a String and a number
 * compare as numbers or fail with Type mismatch (`"abc" = 0`); two Variants put numbers first.
 */
function compare(left: Value, right: Value): number {
	const order = (a: number | string, b: number | string) => (a < b ? -1 : a > b ? 1 : 0);
	const l = left.value;
	const r = right.value;
	if (typeof l === 'string' && typeof r === 'string') return order(foldText(l), foldText(r));
	if (typeof l === typeof r) return order(l, r);
	const textual = typeof l === 'string' ? left : right;
	const numeric = textual === left ? right : left;
	const sign = textual === left ? 1 : -1;
	if (numeric.variant && textual.variant) return sign;
	if (numeric.variant) return order(toText(left), toText(right));
	return order(toNumber(left), toNumber(right));
}

function joined(left: string, right: string): string {
	if (left.length + right.length > MAX_CONDITIONAL_TEXT)
		throw new ConditionalEvalError('Out of string space');
	return left + right;
}

type BinaryRule = (left: Value, right: Value) => ConditionalValue;

const BINARY: Readonly<Record<string, BinaryRule>> = {
	'+': (l, r) =>
		typeof l.value === 'string' && typeof r.value === 'string'
			? joined(l.value, r.value)
			: toNumber(l) + toNumber(r),
	'-': (l, r) => toNumber(l) - toNumber(r),
	'*': (l, r) => toNumber(l) * toNumber(r),
	'/': (l, r) => {
		const divisor = toNumber(r);
		if (divisor === 0) throw new ConditionalEvalError('Division by zero');
		return toNumber(l) / divisor;
	},
	'\\': (l, r) => Math.trunc(toLong(l) / nonZero(toLong(r))),
	Mod: (l, r) => toLong(l) % nonZero(toLong(r)),
	'^': (l, r) => toNumber(l) ** toNumber(r),
	'&': (l, r) => joined(toText(l), toText(r)),
	'=': (l, r) => truth(compare(l, r) === 0).value,
	'<>': (l, r) => truth(compare(l, r) !== 0).value,
	'<': (l, r) => truth(compare(l, r) < 0).value,
	'>': (l, r) => truth(compare(l, r) > 0).value,
	'<=': (l, r) => truth(compare(l, r) <= 0).value,
	'>=': (l, r) => truth(compare(l, r) >= 0).value,
	And: (l, r) => toLong(l) & toLong(r),
	Or: (l, r) => toLong(l) | toLong(r),
	Xor: (l, r) => toLong(l) ^ toLong(r),
	Eqv: (l, r) => ~(toLong(l) ^ toLong(r)),
	Imp: (l, r) => ~toLong(l) | toLong(r),
};

function nonZero(divisor: number): number {
	if (divisor === 0) throw new ConditionalEvalError('Division by zero');
	return divisor;
}

/** Evaluates `#If` and `#Const` expressions against a table of constants. */
export class ConditionalEvaluator {
	readonly #likeBudget: LikeBudget = { left: MAX_LIKE_WORK };
	#definedOnly = false;

	constructor(private readonly constants: ReadonlyMap<string, ConditionalValue>) {}

	/**
	 * The value of `expression`; throws {@link ConditionalEvalError} for what VBA rejects. With
	 * `definedOnly` (a `#Const`) an undefined name is an error; in `#If` it is a Variant holding 0.
	 */
	evaluate(expression: Expression, definedOnly = false): ConditionalValue {
		this.#definedOnly = definedOnly;
		return this.#value(expression).value;
	}

	#like(left: Expression, right: Expression): Value {
		const text = toText(this.#value(left));
		const matched = likeText(text, toText(this.#value(right)), this.#likeBudget);
		if (matched === null) throw new ConditionalEvalError('Invalid pattern string');
		if (matched === undefined) throw new ConditionalEvalError('Expression too complex');
		return truth(matched);
	}

	#constant(name: string): ConditionalValue {
		const value = this.constants.get(name.toLowerCase());
		if (value === undefined && this.#definedOnly)
			throw new ConditionalEvalError('Constant expression required');
		return value ?? 0;
	}

	#value(node: Expression): Value {
		switch (node.kind) {
			case 'NumberLiteral':
			case 'DateLiteral':
			case 'StringLiteral':
				return typed(node.value);
			case 'BooleanLiteral':
				return truth(node.value);
			case 'EmptyLiteral':
			case 'NullLiteral':
				return typed(0);
			case 'Name':
				return { value: this.#constant(node.name.name), variant: true };
			case 'Paren':
				return this.#value(node.expression);
			case 'Unary': {
				const operand = this.#value(node.operand);
				if (node.operator === 'Not') return typed(~toLong(operand));
				return typed(node.operator === '-' ? -toNumber(operand) : toNumber(operand));
			}
			case 'CallOrIndex': {
				const fn =
					node.target.kind === 'Name' ? FUNCTIONS[node.target.name.name.toLowerCase()] : undefined;
				const arg = node.args[0]?.value;
				if (fn && node.args.length === 1 && arg) return typed(fn(this.#value(arg)));
				break;
			}
			case 'Binary': {
				if (node.operator === 'Like') return this.#like(node.left, node.right);
				const rule = BINARY[node.operator];
				if (rule) return typed(rule(this.#value(node.left), this.#value(node.right)));
				break;
			}
			default:
				break;
		}
		throw new ConditionalEvalError('Constant expression required');
	}
}
