// Binds expressions: records a binding for every name-like node and a static type for every
// expression ([MS-VBAL] 5.6). Calls and indexes are delegated to `calls.ts`.
import type { AssignmentStatement, Expression, MemberAccess } from '../../lang/index';
import { basicAssignment, type Binding } from '../bindings';
import { OBJECT, VARIANT, isVariant, scalarType, widerScalar, type StaticType } from '../types';
import { bindInvocation } from './calls';
import type { BindContext } from './context';
import { checkObjectOperand, checkRead, checkTarget, checkTypeOf } from './checks';
import {
	checkMemberArguments,
	checkQualifier,
	isBadAddress,
	isNotCreatable,
	mayBeControl,
} from './name-checks';
import { bindDictionary, bindingType, bindMember, bindName, type NameUse } from './names';
import { checkOperands } from './value-checks';

const LITERAL_TYPES = {
	Integer: scalarType('Integer'),
	Long: scalarType('Long'),
	LongLong: scalarType('LongLong'),
	Single: scalarType('Single'),
	Double: scalarType('Double'),
	Currency: scalarType('Currency'),
} as const;

const SINGLE_SAFE = new Set(['Byte', 'Boolean', 'Integer', 'Single']);
const ARITHMETIC = new Set(['+', '-', '*']);
const COMPARISONS = new Set(['=', '<>', '<', '>', '<=', '>=', 'Like', 'Is']);
const LOGICAL = new Set(['And', 'Or', 'Xor', 'Eqv', 'Imp']);

export class ExpressionBinder {
	constructor(readonly ctx: BindContext) {}

	/** Binds an expression that is read for its value. */
	value(e: Expression): StaticType {
		this.ctx.reads.push(e);
		const type = this.ctx.type(e, this.bind(e, 'value'));
		checkRead(this.ctx, e);
		return type;
	}

	/** Binds a value that is passed on as it is (an object stays an object). */
	objectValue(e: Expression): StaticType {
		const t = this.value(e);
		this.ctx.table.objectUses.add(e);
		return t;
	}

	/** Binds an expression written before `.member` (it may be a module, enum or library name). */
	qualifier(e: Expression): { binding: Binding | null; type: StaticType } {
		const type = this.ctx.type(e, this.bind(e, 'qualifier'));
		const binding = this.ctx.table.bindings.get(e) ?? null;
		// `Now.Count`: the function is called, and its result has no such member.
		if (binding?.kind === 'libraryFunction' && !mayBeControl(this.ctx, binding))
			bindInvocation(this, e, e, [], false);
		return { binding, type };
	}

	/** Binds an assignment target and marks the variable it writes. */
	target(e: Expression, assignment: 'Let' | 'Set' | AssignmentStatement): StaticType {
		const type = this.ctx.type(e, this.bind(e, 'target'));
		checkTarget(this.ctx, e);
		if (typeof assignment !== 'string') {
			const binding = this.ctx.table.bindings.get(e);
			const basic = basicAssignment(
				this.ctx.module,
				assignment,
				binding,
				this.ctx.table.invocations.get(e),
			);
			if (basic) {
				this.ctx.table.objectUses.add(assignment.value);
				this.markWrite(e, 'set');
				if (basic === 'object') return type;
			}
			assignment = assignment.assignment;
		}
		this.markWrite(e, assignment === 'Set' ? 'set' : 'let');
		return type;
	}

	/** Marks the variable an expression stores into (`x`, `a(1)`, `u.f`, `a(1).f`). */
	markWrite(e: Expression, how: 'let' | 'set' | 'for' | 'redim' | 'string' | 'byref'): void {
		let node: Expression = e;
		let part = false;
		while (node.kind === 'CallOrIndex' || node.kind === 'MemberAccess' || node.kind === 'Paren') {
			if (node.kind === 'Paren') return;
			const b = this.ctx.table.bindings.get(node);
			// State.counter is the module slot itself. Only descend through
			// actual record fields or indexes when tracking writes to its parts.
			if (node.kind === 'MemberAccess' && b?.kind === 'variable' && b.symbol.scope === 'module')
				break;
			if (node.kind === 'MemberAccess' && b?.kind !== 'udtField') return this.sharedWrite();
			const inv = this.ctx.table.invocations.get(node);
			if (node.kind === 'CallOrIndex' && inv?.kind !== 'index' && inv?.kind !== 'dynamic')
				return this.sharedWrite();
			// `v(1) = 5` on a Variant holding an object Lets the object's default member.
			if (node.kind === 'CallOrIndex' && inv?.kind === 'dynamic') {
				this.sharedWrite();
				this.defaultLet(null);
			}
			if (node.kind === 'MemberAccess' && node.object === null) return this.sharedWrite();
			node = node.kind === 'CallOrIndex' ? node.target : (node.object as Expression);
			part = true;
		}
		const b = this.ctx.table.bindings.get(node);
		if (
			!b ||
			(b.kind !== 'variable' && b.kind !== 'param' && b.kind !== 'implicit' && b.kind !== 'result')
		)
			return this.sharedWrite();
		if (
			// Module and instance fields, and Static locals, outlive this activation.
			(b.kind === 'variable' &&
				(b.symbol.scope === 'module' ||
					b.symbol.scope === 'instance' ||
					b.symbol.scope === 'static')) ||
			(b.kind === 'param' && b.symbol.passing === 'ByRef') ||
			// Let to an object variable assigns the object's default member.
			(how === 'let' && !part && b.symbol.type.kind === 'object')
		)
			this.sharedWrite();
		if (how === 'let' && !part && b.symbol.type.kind === 'object') this.defaultLet(b.symbol.type);
		const u = b.symbol.usage;
		if (part) u.partWritten = true;
		else if (how === 'let') u.letWritten = true;
		else if (how === 'set') u.setWritten = true;
		else if (how === 'for') u.forCounter = true;
		else if (how === 'redim') u.redimmed = true;
		else if (how === 'string') u.stringStatement = true;
		else u.passedByRef = true;
	}

	/**
	 * A Let that assigns an object's default member runs code implicitly: the procedure gets
	 * `implicitCalls`, and a class's default Property Let joins its callees.
	 */
	private defaultLet(type: StaticType | null): void {
		const p = this.ctx.procedure;
		if (!p) return;
		p.facts.implicitCalls = true;
		if (type?.kind !== 'object' || !type.classModule) return;
		const d = this.ctx.scope.project.module(type.classModule)?.defaultMember;
		const proc = d ? (d.let ?? d.set) : null;
		if (proc) p.facts.callees.add(proc);
	}

	/** Records that the procedure writes storage another activation can see. */
	private sharedWrite(): void {
		if (this.ctx.procedure) this.ctx.procedure.facts.writesShared = true;
	}

	/** Binds any expression; `use` says how a name at its root is used. */
	bind(e: Expression, use: NameUse): StaticType {
		switch (e.kind) {
			case 'NumberLiteral':
				return LITERAL_TYPES[e.literalType];
			case 'StringLiteral':
				return scalarType('String');
			case 'DateLiteral':
				return scalarType('Date');
			case 'BooleanLiteral':
				return scalarType('Boolean');
			case 'NothingLiteral':
				return OBJECT;
			case 'EmptyLiteral':
			case 'NullLiteral':
				return VARIANT;
			case 'Name': {
				const b = bindName(this.ctx, e, use, false);
				this.markRead(b, use);
				if (
					use !== 'qualifier' &&
					use !== 'target' &&
					(b.kind === 'procedure' || b.kind === 'libraryFunction' || b.kind === 'declare')
				)
					bindInvocation(this, e, e, [], use === 'call');
				return bindingType(b);
			}
			case 'Me':
				if (!this.ctx.module.hasMe) this.ctx.report('invalid-use-of-me', e.span);
				return bindingType(this.ctx.bind(e, { kind: 'me', module: this.ctx.module }));
			case 'MemberAccess':
				return this.member(e, use);
			case 'DictionaryAccess': {
				const objectType = e.object ? this.objectValue(e.object) : this.withSubject(e);
				if (e.object) {
					const b = this.ctx.table.bindings.get(e.object);
					checkQualifier(this.ctx, e.object, b, objectType);
				}
				return bindingType(bindDictionary(this.ctx, e, objectType));
			}
			case 'CallOrIndex':
				return bindInvocation(this, e, e.target, e.args, use === 'call', use === 'target');
			case 'Paren':
				return this.value(e.expression);
			case 'Unary': {
				const t = this.value(e.operand);
				if (e.operand.kind === 'NothingLiteral' || e.operand.kind === 'AddressOf')
					checkOperands(this.ctx, e.operator, [e.operand]);
				// `Not` of an array variable reads its descriptor's address, a LongPtr.
				return e.operator === 'Not' && t.kind === 'array' ? LITERAL_TYPES.LongLong : t;
			}
			case 'Binary':
				if (e.operator === 'Is') {
					const [left, right] = [this.objectValue(e.left), this.objectValue(e.right)];
					checkObjectOperand(this.ctx, e.left, left);
					checkObjectOperand(this.ctx, e.right, right);
					return this.binary(e.operator, left, right);
				}
				{
					const [left, right] = [this.value(e.left), this.value(e.right)];
					checkOperands(this.ctx, e.operator, [e.left, e.right]);
					return this.binary(e.operator, left, right);
				}
			case 'TypeOf':
				checkTypeOf(this.ctx, e.expression, this.objectValue(e.expression));
				return scalarType('Boolean');
			case 'New': {
				const t = this.ctx.types.named(e.type, this.ctx.module);
				if (this.ctx.module.basic) {
					if (t.kind !== 'object') this.ctx.report('invalid-qualifier', e.type.span, e.type.name);
				} else if (isNotCreatable(this.ctx.types, this.ctx.scope.project, e.type, this.ctx.module))
					this.ctx.report('invalid-use-of-new', e.type.span);
				return t;
			}
			case 'AddressOf': {
				this.qualifier(e.procedure);
				const b = this.ctx.table.bindings.get(e.procedure);
				if (!this.ctx.module.basic && isBadAddress(b))
					this.ctx.report('invalid-use-of-addressof', e.procedure.span);
				else if (b?.kind !== 'procedure' && b?.kind !== 'unresolved')
					this.ctx.report('sub-or-function-not-defined', e.procedure.span);
				return scalarType('LongLong');
			}
			case 'FileNumber':
				return this.value(e.expression);
			case 'InvalidExpression':
				return VARIANT;
		}
	}

	private markRead(b: Binding, use: NameUse): void {
		if (use === 'target') return;
		if (b.kind === 'variable' || b.kind === 'param' || b.kind === 'implicit')
			b.symbol.usage.read = true;
	}

	private member(e: MemberAccess, use: NameUse): StaticType {
		let objectBinding: Binding | null = null;
		let objectType: StaticType;
		if (e.object) {
			const q = this.qualifier(e.object);
			objectBinding = q.binding;
			objectType = q.type;
			if (checkQualifier(this.ctx, e.object, q.binding, q.type)) {
				this.ctx.bind(e, { kind: 'unresolved', name: e.member.name, number: 424 });
				return VARIANT;
			}
		} else objectType = this.withSubject(e);
		const b = bindMember(this.ctx, e, objectBinding, objectType, use);
		this.markRead(b, use);
		if (
			use !== 'qualifier' &&
			use !== 'target' &&
			use !== 'callee' &&
			(b.kind === 'procedure' || b.kind === 'libraryFunction')
		)
			bindInvocation(this, e, e, [], use === 'call');
		else if (use === 'value') checkMemberArguments(this.ctx, b, 0, e);
		return bindingType(b);
	}

	/** The static type of the innermost With subject, recording the `.member`'s block. */
	withSubject(e: Expression): StaticType {
		const block = this.ctx.withStack.at(-1);
		if (!block) {
			this.ctx.report('invalid-qualifier', e.span);
			return VARIANT;
		}
		this.ctx.table.withRefs.set(e, block);
		return block.subjectType;
	}

	private binary(op: string, a: StaticType, b: StaticType): StaticType {
		if (op === 'Is') return scalarType('Boolean');
		if (isVariant(a) || isVariant(b) || a.kind !== 'scalar' || b.kind !== 'scalar') return VARIANT;
		if (COMPARISONS.has(op)) return scalarType('Boolean');
		if (op === '&') return scalarType('String');
		if (op === '^') return scalarType('Double');
		if (op === '/') return scalarType(givesSingle(a.name, b.name) ? 'Single' : 'Double');
		if (
			(a.name === 'Currency' && (b.name === 'Single' || b.name === 'Double')) ||
			(b.name === 'Currency' && (a.name === 'Single' || a.name === 'Double'))
		) {
			if (op === '+' || op === '-') return scalarType('Currency');
			if (op === '*') return scalarType('Double');
		}
		if (LOGICAL.has(op) && a.name === 'Boolean' && b.name === 'Boolean') return a;
		const wide = widerScalar(a, b);
		if (wide.name === 'Single' && ARITHMETIC.has(op) && !givesSingle(a.name, b.name))
			return scalarType('Double');
		return wide;
	}
}

/** Arithmetic with a Single stays Single only with a type a Single holds exactly: not a Long. */
function givesSingle(a: string, b: string): boolean {
	const exact = (name: string) => SINGLE_SAFE.has(name);
	return (a === 'Single' && exact(b)) || (b === 'Single' && exact(a));
}
