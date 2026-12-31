// Compiles expressions ([MS-VBAL] 5.6) into closures over a `Frame`: one handler per expression
// kind in a dispatch table. Names, member accesses and calls delegate to `names.ts` and
// `calls.ts`; every closure stays synchronous until a host answers with a Promise.
import type {
	Argument,
	DictionaryAccess,
	Expression,
	MemberAccess,
	NumberLiteral,
	Statement,
} from '../../lang/index';
import {
	EMPTY,
	NOTHING,
	NULL,
	VbaRuntimeError,
	curFromNumber,
	vBool,
	vCur,
	vDate,
	vDbl,
	vInt,
	vLLng,
	vLng,
	vSng,
	vStr,
	type Value,
	type VbaSession,
} from '../../runtime/index';
import {
	DoubleConstants,
	currencyConversion,
	doubleExpression,
	isVariant,
	wholeNumberType,
	type StaticType,
} from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import { whileHeld } from '../holding';
import { binaryOperator, unaryOperator } from '../ops';
import { typeOfTest } from '../objects/type-of';
import { invocationValue } from './calls';
import type { CompileContext } from './context';
import { leftWaits } from './deferred';
import { mayDrop } from './held';
import { isSimple, operand, variantOperand, variantOperation } from './operands';
import { memberValue, nameValue } from './names';
import { referenceOf, type RefCompiler } from './refs';
import { notArray } from './addresses';
import { doubleValue, currencyValue, asCurrency } from './double-expression';
import { DynamicNames } from './dynamic';
import { fail, type Access, type Eval, type RefEval } from './types';

type Handler<K extends Expression['kind']> = (
	x: ExpressionCompiler,
	e: Extract<Expression, { kind: K }>,
) => Eval;
type Table = { readonly [K in Expression['kind']]: Handler<K> };

const constant =
	(v: Value): Eval =>
	() =>
		v;

function numberValue(e: NumberLiteral): Value {
	switch (e.literalType) {
		case 'Integer':
			return vInt(e.value);
		case 'Long':
			return vLng(e.value);
		case 'LongLong':
			return vLLng(BigInt(e.bigValue ?? Math.trunc(e.value)));
		case 'Single':
			return vSng(e.value);
		case 'Currency':
			return vCur(e.exact ? BigInt(e.exact.mantissa) : curFromNumber(e.value));
		default:
			return vDbl(e.value);
	}
}

/** Whether an operand the binder calls a Variant is a whole number of a known type in Office. */
const isWhole = (x: ExpressionCompiler, e: Expression): boolean =>
	!x.ctx.module.basic && wholeNumberType(x.ctx.program, e) !== undefined;

const HANDLERS: Table = {
	NumberLiteral: (_x, e) => constant(numberValue(e)),
	StringLiteral: (_x, e) => constant(vStr(e.value)),
	DateLiteral: (_x, e) => constant(vDate(e.value)),
	BooleanLiteral: (_x, e) => constant(vBool(e.value)),
	NothingLiteral: () => constant(NOTHING),
	EmptyLiteral: () => constant(EMPTY),
	NullLiteral: () => constant(NULL),
	Name: (x, e) => nameValue(x, e, 'get'),
	Me: () => (f) => (f.me ? { vt: 9, v: f.me } : NOTHING),
	MemberAccess: (x, e) => memberValue(x, e, 'get'),
	DictionaryAccess: (x, e) => memberValue(x, e, 'get'),
	CallOrIndex: (x, e) => {
		const cur = currencyConversion(x.ctx.program, e);
		if (cur) return currencyValue(x, cur);
		const plan = doubleExpression(x.ctx.program, e);
		return plan ? doubleValue(x, plan) : invocationValue(x, e, e.target, e.args, 'get');
	},
	Paren: (x, e) => x.value(e.expression),
	Unary: (x, e) => {
		if (e.operator === 'Not' && x.ctx.typeOf(e.operand).kind === 'array')
			return notArray(x, e.operand);
		const strict = !isVariant(x.ctx.typeOf(e.operand));
		const op = unaryOperator(e.operator, strict || isWhole(x, e.operand));
		const value = x.value(e.operand);
		const a: Eval = strict
			? operand(value)
			: (f) => andThen(value(f), (v) => (v.vt === 9 ? variantOperand(v, e.operator, f.run) : v));
		return (f) => {
			const v = a(f);
			return v instanceof Promise ? v.then((y) => op(y, f.session)) : op(v, f.session);
		};
	},
	Binary: (x, e) => {
		const folded = x.constants.fold(e);
		if (folded !== undefined) return constant(vDbl(folded));
		const plan = doubleExpression(x.ctx.program, e);
		if (plan) return doubleValue(x, plan);
		const lt = x.ctx.typeOf(e.left);
		const rt = x.ctx.typeOf(e.right);
		const op = binaryOperator(e.operator, {
			// `W * H` of two constants does not widen, though the binder has no type for them.
			strict:
				(!isVariant(lt) || isWhole(x, e.left)) && (!isVariant(rt) || isWhole(x, e.right)),
			compareText: x.ctx.compareText,
			typed: x.ctx.program.comparisonTyping(e.left, e.right),
		});
		const raw = e.operator === 'Is';
		const add = e.operator === '+' || e.operator === '-';
		const l = raw
			? x.value(e.left)
			: ((add ? asCurrency(x, e.left, rt) : undefined) ??
				(isVariant(lt) ? x.value(e.left) : x.scalar(e.left)));
		const r = raw
			? x.value(e.right)
			: ((add ? asCurrency(x, e.right, lt) : undefined) ??
				(isVariant(rt) ? x.value(e.right) : x.scalar(e.right)));
		if (!raw && (isVariant(lt) || isVariant(rt))) return variantOperation(x, e, l, r, op);
		// Only `Is` has an object as its operand: any other has read its default member by then.
		if (raw && mayDrop(x.ctx, [e.right], undefined))
			return (f) => andThen(l(f), (a) => whileHeld(a, () => binaryRest(a, r, op, f)));
		if (leftWaits(x.ctx, e))
			return (f) => andThen(r(f), (b) => andThen(l(f), (a) => op(a, b, f.session)));
		return (f) => {
			const a = l(f);
			if (a instanceof Promise) return a.then((av) => binaryRest(av, r, op, f));
			return binaryRest(a, r, op, f);
		};
	},
	TypeOf: (x, e) => {
		const test = typeOfTest(x.ctx, e.type);
		const v = x.value(e.expression);
		return (f) => {
			const o = v(f);
			return o instanceof Promise ? o.then((y) => vBool(test(y))) : vBool(test(o));
		};
	},
	New: (x, e) => {
		const type = x.ctx.typeOf(e);
		return (f) => x.ctx.services.createObject(type, f.run);
	},
	// An opaque address: it can be stored, compared and passed on, but no DLL can call it.
	AddressOf: (x, e) => {
		const b = x.ctx.binding(e.procedure);
		const proc = b?.kind === 'procedure' ? b.group.any : null;
		if (!proc) return fail(35);
		return (f) => vLLng(BigInt(f.session.addresses.of(proc)));
	},
	// `#n` in `Input(count, #n)`: the `#` only marks the file number.
	FileNumber: (x, e) => x.scalar(e.expression),
	InvalidExpression: () => () => {
		throw new VbaRuntimeError(5, 'Syntax error');
	},
};

function binaryRest(
	a: Value,
	r: Eval,
	op: (a: Value, b: Value, s: VbaSession) => Value,
	f: Parameters<Eval>[0],
): MaybeValue {
	const b = r(f);
	return b instanceof Promise ? b.then((bv) => op(a, bv, f.session)) : op(a, b, f.session);
}

export class ExpressionCompiler implements RefCompiler {
	readonly dynamics: DynamicNames;
	readonly constants = new DoubleConstants();
	readonly hoisted = new Map<Expression, Eval>();

	constructor(readonly ctx: CompileContext) {
		this.dynamics = new DynamicNames(ctx);
	}

	/** The value of an expression. */
	value(e: Expression): Eval {
		const ran = this.hoisted.size > 0 ? this.hoisted.get(e) : undefined;
		if (ran) return ran;
		return (HANDLERS[e.kind] as Handler<Expression['kind']>)(this, e as never);
	}

	/** The simple data value (an object's default member). */
	scalar(e: Expression): Eval {
		return isSimple(this, e) ? this.value(e) : operand(this.value(e));
	}

	/** A reference to the storage an expression names, or a temporary holding its value. */
	ref(e: Expression): RefEval {
		return referenceOf(this, e);
	}

	/** The rule of the binder's early-bound arguments: a variable, an element or a record's field. */
	isVariable(e: Expression): boolean {
		const b = this.ctx.binding(e);
		switch (e.kind) {
			case 'Name':
				if (b?.kind === 'dynamic') return b.fallback !== null;
				return (
					b?.kind === 'variable' ||
					b?.kind === 'param' ||
					b?.kind === 'implicit' ||
					b?.kind === 'result'
				);
			case 'CallOrIndex': {
				const inv = this.ctx.invocation(e)?.kind;
				const whole = !e.args.length && this.ctx.typeOf(e.target).kind === 'array';
				return (inv === 'index' || inv === 'dynamic' || whole) && this.isVariable(e.target);
			}
			case 'MemberAccess':
				if (b?.kind === 'variable') return b.symbol.scope === 'module';
				return b?.kind === 'udtField' && (e.object === null || this.isVariable(e.object));
			default:
				return false;
		}
	}

	invoke(
		node: Expression | Statement,
		target: Expression,
		args: readonly Argument[],
		access: Access,
	): Eval {
		return invocationValue(this, node, target, args, access);
	}

	/** A name or member standing alone as a statement (`DoIt`, `obj.Refresh`). */
	statement(e: Expression): Eval {
		if (e.kind === 'Name') return nameValue(this, e, 'call');
		if (e.kind === 'MemberAccess' || e.kind === 'DictionaryAccess')
			return memberValue(this, e, 'call');
		return this.value(e);
	}

	/**
	 * The object of a member access, seen through its static type: an object declared as an
	 * interface the class implements is viewed through that interface, wherever it came from (an
	 * array element, a field, a function result).
	 */
	qualifier(e: MemberAccess | DictionaryAccess): Eval {
		let raw: Eval;
		let type: StaticType;
		if (e.object) {
			raw = this.value(e.object);
			type = this.ctx.typeOf(e.object);
		} else {
			const block = this.ctx.withBlock(e);
			if (!block)
				return () => {
					throw new VbaRuntimeError(91);
				};
			const id = block.id;
			type = block.subjectType;
			raw =
				type.kind === 'udt'
					? (f) => {
							const record = f.withRefs?.[id];
							if (!record) throw new VbaRuntimeError(91);
							return record.get();
						}
					: (f) => f.with?.[id] ?? NOTHING;
		}
		if (type.kind !== 'object' || !type.classModule) return raw;
		const cast = this.ctx.services.castObject(type);
		return (f) => {
			const v = raw(f);
			return v instanceof Promise ? v.then(cast) : cast(v);
		};
	}
}
