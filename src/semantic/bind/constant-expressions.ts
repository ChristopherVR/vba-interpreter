// Constant expressions ([MS-VBAL] 5.6.16.1, 5.2.3.2): which expressions are constant, and the
// value of the numeric ones the checks on bounds, lengths and ranges need.
import type { Expression } from '../../lang/index';
import type { Binding } from '../bindings';
import type { BindingTable } from '../program';
import type { ConstSymbol, EnumMemberSymbol } from '../symbols';

/** The functions a constant expression may call, except in a Const statement. */
const FOLDED = new Set(
	'int fix abs sgn len lenb cbool cbyte ccur cdate cdbl cint clng clnglng clngptr csng cstr cvar'.split(
		' ',
	),
);

/** The name at the root of `a.b(1).c`, with what it is bound to. */
function rootBinding(table: BindingTable, e: Expression): Binding | undefined {
	let node: Expression | null = e;
	while (node) {
		if (node.kind === 'MemberAccess' || node.kind === 'DictionaryAccess') node = node.object;
		else if (node.kind === 'CallOrIndex') node = node.target;
		else return table.bindings.get(node);
	}
	return undefined;
}

/** Whether a name is certainly not a constant: a variable or a call, not something of the host. */
function isVarying(table: BindingTable, e: Expression, b: Binding | undefined): boolean {
	switch (b?.kind) {
		case 'variable':
		case 'param':
		case 'implicit':
		case 'result':
		case 'procedure':
		case 'declare':
		case 'libraryFunction':
		case 'libraryObject':
		case 'udtField':
		case 'errMember':
		case 'debugMember':
		case 'me':
			return true;
		case 'member': {
			const root = rootBinding(table, e);
			return root !== b && isVarying(table, e, root);
		}
		default:
			return false;
	}
}

/**
 * The first part of `e` that is certainly not constant, or undefined. `inConst` is for the value
 * of a Const statement, which may call no function at all and hold no object.
 */
export function varyingPart(
	table: BindingTable,
	e: Expression,
	inConst: boolean,
): Expression | undefined {
	const pending = [e];
	for (let node = pending.pop(); node; node = pending.pop()) {
		switch (node.kind) {
			case 'NothingLiteral':
				if (inConst) return node;
				break;
			case 'Paren':
				pending.push(node.expression);
				break;
			case 'Unary':
				pending.push(node.operand);
				break;
			case 'Binary':
				if (inConst && node.operator === 'Is') return node;
				pending.push(node.right, node.left);
				break;
			case 'Name':
			case 'MemberAccess':
			case 'DictionaryAccess':
				if (isVarying(table, node, table.bindings.get(node))) return node;
				break;
			case 'CallOrIndex': {
				const b = table.bindings.get(node.target);
				if (!inConst && b?.kind === 'libraryFunction' && FOLDED.has(b.entry.name.toLowerCase())) {
					for (const a of [...node.args].reverse()) if (a.value) pending.push(a.value);
				} else if (isVarying(table, node.target, b)) return node;
				break;
			}
			case 'New':
			case 'AddressOf':
			case 'TypeOf':
			case 'Me':
				return node;
			default:
		}
	}
	return undefined;
}

/** Rounds as VBA converts to a whole number: a half goes to the even neighbour. */
export function toWhole(n: number): number {
	const floor = Math.floor(n);
	const part = n - floor;
	if (part !== 0.5) return part < 0.5 ? floor : floor + 1;
	return floor % 2 === 0 ? floor : floor + 1;
}

const MAX_DEPTH = 200;
const WHOLE = new Set(['Byte', 'Integer', 'Long', 'LongLong', 'LongPtr']);

/**
 * Works out numeric constants from literals, `+`, `-`, `*` and other constants. What it does not
 * know (other operators, strings, host constants, very deep or long chains) has no value.
 */
export class NumericConstants {
	private readonly known = new Map<Expression, number | undefined>();

	constructor(private readonly table: BindingTable) {}

	valueOf(e: Expression, depth = 0): number | undefined {
		if (depth > MAX_DEPTH) return undefined;
		if (this.known.has(e)) return this.known.get(e);
		// A constant that uses itself finds this entry.
		this.known.set(e, undefined);
		const n = this.compute(e, depth + 1);
		const value = n !== undefined && Number.isFinite(n) ? n : undefined;
		this.known.set(e, value);
		return value;
	}

	private compute(e: Expression, depth: number): number | undefined {
		switch (e.kind) {
			case 'NumberLiteral':
				return e.value;
			case 'Paren':
				return this.valueOf(e.expression, depth);
			case 'Unary': {
				const n = e.operator === 'Not' ? undefined : this.valueOf(e.operand, depth);
				return n === undefined ? undefined : e.operator === '-' ? -n : n;
			}
			case 'Binary': {
				if (e.operator !== '+' && e.operator !== '-' && e.operator !== '*') return undefined;
				const a = this.valueOf(e.left, depth);
				const b = a === undefined ? undefined : this.valueOf(e.right, depth);
				if (a === undefined || b === undefined) return undefined;
				return e.operator === '+' ? a + b : e.operator === '-' ? a - b : a * b;
			}
			case 'Name':
			case 'MemberAccess': {
				const b = this.table.bindings.get(e);
				if (b?.kind === 'const') return this.constant(b.symbol, depth);
				return b?.kind === 'enumMember' ? this.enumMember(b.symbol, depth) : undefined;
			}
			default:
				return undefined;
		}
	}

	private constant(c: ConstSymbol, depth: number): number | undefined {
		const n = this.valueOf(c.value, depth);
		if (n === undefined || c.type === null) return n;
		if (c.type.kind !== 'scalar') return undefined;
		if (WHOLE.has(c.type.name)) return toWhole(n);
		return c.type.name === 'Double' ? n : undefined;
	}

	private enumMember(member: EnumMemberSymbol, depth: number): number | undefined {
		let m = member;
		for (let steps = 0; steps < MAX_DEPTH; steps++) {
			if (m.value) {
				const n = this.valueOf(m.value, depth);
				return n === undefined ? undefined : toWhole(n) + steps;
			}
			if (!m.previous) return steps;
			m = m.previous;
		}
		return undefined;
	}
}
