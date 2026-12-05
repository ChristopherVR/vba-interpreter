import type { Expression } from './ast/expressions';
import type { ConditionalValue } from './ast/module';

/** A conditional compilation expression that cannot be evaluated. */
export class ConditionalEvalError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'ConditionalEvalError';
	}
}

const truth = (value: boolean): number => (value ? -1 : 0);

function toNumber(value: ConditionalValue): number {
	if (typeof value === 'number') return value;
	const trimmed = value.trim();
	if (/^true$/i.test(trimmed)) return -1;
	if (/^false$/i.test(trimmed)) return 0;
	const number = trimmed === '' ? Number.NaN : Number(trimmed);
	if (Number.isNaN(number)) throw new ConditionalEvalError('Type mismatch');
	return number;
}

function toInteger(value: ConditionalValue): number {
	const number = Math.round(toNumber(value));
	if (Math.abs(number) > 2_147_483_648) throw new ConditionalEvalError('Overflow');
	return number | 0;
}

function toText(value: ConditionalValue): string {
	return typeof value === 'string' ? value : String(value);
}

/** Whether a condition is true: any non-zero number. */
export function isTruthy(value: ConditionalValue): boolean {
	return toNumber(value) !== 0;
}

const FUNCTIONS: Readonly<Record<string, (value: ConditionalValue) => ConditionalValue>> = {
	abs: (v) => Math.abs(toNumber(v)),
	sgn: (v) => Math.sign(toNumber(v)),
	int: (v) => Math.floor(toNumber(v)),
	fix: (v) => Math.trunc(toNumber(v)),
	len: (v) => toText(v).length,
	cbool: (v) => truth(toNumber(v) !== 0),
	cint: (v) => toInteger(v),
	clng: (v) => toInteger(v),
	cbyte: (v) => toInteger(v),
	cdbl: (v) => toNumber(v),
	csng: (v) => toNumber(v),
	cstr: (v) => toText(v),
};

function compare(left: ConditionalValue, right: ConditionalValue): number {
	if (typeof left === 'string' && typeof right === 'string')
		return left < right ? -1 : left > right ? 1 : 0;
	const a = toNumber(left);
	const b = toNumber(right);
	return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Evaluates a `#If` or `#Const` expression ([MS-VBAL] 3.4.1): literals, other conditional
 * constants (an undefined one is Empty, so 0), the operators and a few conversion functions.
 */
export function evaluateConditional(
	expression: Expression,
	constants: ReadonlyMap<string, ConditionalValue>,
): ConditionalValue {
	const evaluate = (node: Expression): ConditionalValue => {
		switch (node.kind) {
			case 'NumberLiteral':
			case 'DateLiteral':
				return node.value;
			case 'StringLiteral':
				return node.value;
			case 'BooleanLiteral':
				return truth(node.value);
			case 'EmptyLiteral':
			case 'NullLiteral':
				return 0;
			case 'Name':
				return constants.get(node.name.name.toLowerCase()) ?? 0;
			case 'Paren':
				return evaluate(node.expression);
			case 'Unary': {
				const operand = evaluate(node.operand);
				if (node.operator === 'Not') return ~toInteger(operand);
				return node.operator === '-' ? -toNumber(operand) : toNumber(operand);
			}
			case 'CallOrIndex': {
				const fn =
					node.target.kind === 'Name' ? FUNCTIONS[node.target.name.name.toLowerCase()] : undefined;
				const arg = node.args[0]?.value;
				if (!fn || node.args.length !== 1 || !arg) break;
				return fn(evaluate(arg));
			}
			case 'Binary': {
				const left = evaluate(node.left);
				const right = evaluate(node.right);
				switch (node.operator) {
					case '+':
						return typeof left === 'string' && typeof right === 'string'
							? left + right
							: toNumber(left) + toNumber(right);
					case '-':
						return toNumber(left) - toNumber(right);
					case '*':
						return toNumber(left) * toNumber(right);
					case '/':
					case '\\':
					case 'Mod': {
						const divisor = node.operator === '/' ? toNumber(right) : toInteger(right);
						if (divisor === 0) throw new ConditionalEvalError('Division by zero');
						if (node.operator === '/') return toNumber(left) / divisor;
						const dividend = toInteger(left);
						return node.operator === 'Mod' ? dividend % divisor : Math.trunc(dividend / divisor);
					}
					case '^':
						return toNumber(left) ** toNumber(right);
					case '&':
						return toText(left) + toText(right);
					case '=':
						return truth(compare(left, right) === 0);
					case '<>':
						return truth(compare(left, right) !== 0);
					case '<':
						return truth(compare(left, right) < 0);
					case '>':
						return truth(compare(left, right) > 0);
					case '<=':
						return truth(compare(left, right) <= 0);
					case '>=':
						return truth(compare(left, right) >= 0);
					case 'And':
						return toInteger(left) & toInteger(right);
					case 'Or':
						return toInteger(left) | toInteger(right);
					case 'Xor':
						return toInteger(left) ^ toInteger(right);
					case 'Eqv':
						return ~(toInteger(left) ^ toInteger(right));
					case 'Imp':
						return ~toInteger(left) | toInteger(right);
					default:
						break;
				}
				break;
			}
			default:
				break;
		}
		throw new ConditionalEvalError('Constant expression required');
	};
	return evaluate(expression);
}
