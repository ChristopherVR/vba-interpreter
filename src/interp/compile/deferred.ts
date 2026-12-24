// What Office reads last (conformance case evaluation_order). While an argument, an operand or an
// index still calls a procedure, a plain variable is not read yet: `Take n, Next()` passes the `n`
// that Next left behind. The calls of a list run in order first; then variables, and expressions
// made only of them, are worked out.
import type { BinaryExpression, Expression } from '../../lang/index';
import { EMPTY, type Value } from '../../runtime/index';
import { isVariant, type StaticType } from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import type { CompileContext } from './context';
import type { Part } from './collect';
import { callsCode } from './held';
import type { Compiler, Eval } from './types';

/** Functions that are operators to the compiler, not calls into the library. */
const OPERATORS: ReadonlySet<string> = new Set(
	'CBool CByte CCur CDate CDbl CDec CInt CLng CLngLng CLngPtr CSng CStr CVar Abs Int Fix Sgn Len LenB'.split(
		' ',
	),
);

const isOperatorCall = (ctx: CompileContext, e: Expression): boolean => {
	const inv = e.kind === 'CallOrIndex' ? ctx.invocation(e) : undefined;
	return inv?.kind === 'library' && OPERATORS.has(inv.entry.name);
};

/** A variable, a record's field or an element of a declared array: read without running code. */
export function isPlain(ctx: CompileContext, e: Expression): boolean {
	const b = ctx.binding(e);
	switch (e.kind) {
		case 'Name':
			if (b?.kind === 'variable') return !b.symbol.isNew;
			return b?.kind === 'param' || b?.kind === 'implicit' || b?.kind === 'result';
		case 'MemberAccess':
			if (b?.kind === 'variable') return b.symbol.scope === 'module' && !b.symbol.isNew;
			if (b?.kind !== 'udtField' || b.field.isNew) return false;
			return e.object === null || isPlain(ctx, e.object);
		case 'CallOrIndex':
			return (
				ctx.invocation(e)?.kind === 'index' &&
				isPlain(ctx, e.target) &&
				e.args.every((a) => a.value && isInert(ctx, a.value))
			);
		default:
			return false;
	}
}

/** The operands of an expression the compiler works out itself, null for any other. */
function operandsOf(ctx: CompileContext, e: Expression): readonly Expression[] | null {
	switch (e.kind) {
		case 'Paren':
			return [e.expression];
		case 'Unary':
			return [e.operand];
		case 'Binary':
			return e.operator === 'Is' ? null : [e.left, e.right];
		case 'CallOrIndex': {
			const given = e.args.map((a) => a.value);
			const inPlace =
				isOperatorCall(ctx, e) || (ctx.invocation(e)?.kind === 'index' && isPlain(ctx, e.target));
			return inPlace && given.every((a) => a !== null) ? (given as Expression[]) : null;
		}
		default:
			return null;
	}
}

const LITERALS = /^(?:Number|String|Date|Boolean|Nothing|Empty|Null)Literal$/;

/** Made of variables, constants and operators alone. Depth is bounded by the parser's nesting. */
export function isInert(ctx: CompileContext, e: Expression): boolean {
	if (LITERALS.test(e.kind) || isPlain(ctx, e)) return true;
	const kind = ctx.binding(e)?.kind;
	if (kind === 'const' || kind === 'enumMember' || kind === 'libraryConstant') return true;
	return operandsOf(ctx, e)?.every((o) => isInert(ctx, o)) ?? false;
}

/** Whether every value in an inert expression has a declared type. */
const isTyped = (ctx: CompileContext, e: Expression): boolean =>
	!isVariant(ctx.typeOf(e)) && (operandsOf(ctx, e)?.every((o) => isTyped(ctx, o)) ?? true);

const nameOf = (t: StaticType): string => (t.kind === 'scalar' ? t.name : '');

/** Whether an operator on two declared types is worked out in Double. */
function inDouble(operator: string, left: StaticType, right: StaticType): boolean {
	if (operator === '/' || operator === '^') return true;
	if (!/^(?:[-+*=<>]|<>|<=|>=)$/.test(operator)) return false;
	const names = [nameOf(left), nameOf(right)];
	if (names.includes('Currency') || names.every((n) => n === 'String')) return false;
	return names.some((n) => n === 'Double' || n === 'Single' || n === 'Date' || n === 'String');
}

/** Whether the left operand is read only after a call in the right one. */
export function leftWaits(ctx: CompileContext, e: BinaryExpression): boolean {
	if (ctx.module.basic || e.operator === 'Is' || !callsCode(ctx, [e.right], undefined))
		return false;
	let left = e.left;
	while (left.kind === 'Paren') left = left.expression;
	const lt = ctx.typeOf(e.left);
	const rt = ctx.typeOf(e.right);
	// A Variant and a String are handed to the operator where they are stored.
	if (isPlain(ctx, left) && (isVariant(lt) || nameOf(lt) === 'String')) return true;
	if (isVariant(lt) || isVariant(rt) || !inDouble(e.operator, lt, rt)) return false;
	return isInert(ctx, left) && isTyped(ctx, left);
}

/** The outermost parts of `e` that call something, in order. */
export function callsIn(ctx: CompileContext, e: Expression, out: Expression[]): Expression[] {
	if (isInert(ctx, e)) return out;
	const operands = operandsOf(ctx, e);
	if (!operands) out.push(e);
	else for (const o of operands) callsIn(ctx, o, out);
	return out;
}

/** One argument of a list: how to compile it, and whether its plain parts are read last. */
export interface Item<T> {
	readonly source: Expression | null | undefined;
	/** `place` passes a variable itself, `late` takes a value, `now` evaluates where it stands. */
	readonly reads: 'place' | 'late' | 'now';
	readonly compile: () => Part<T>;
}

/** A list split into what runs in order and what is read once all of it has run. */
export interface Split<T> {
	readonly parts: readonly Part<T | Value>[];
	readonly sources: readonly (Expression | null | undefined)[];
	readonly finish: (f: Frame, ran: readonly (T | Value)[]) => MaybePromise<T[]>;
}

/** Splits an argument list in which a later argument calls something; null when none does. */
export function splitList<T>(x: Compiler, items: readonly Item<T>[]): Split<T> | null {
	const { ctx } = x;
	if (ctx.module.basic) return null;
	let last = items.length - 1;
	while (last > 0 && !callsCode(ctx, [items[last]?.source], undefined)) last--;
	if (last <= 0) return null;
	const parts: Part<T | Value>[] = [];
	const sources: (Expression | null | undefined)[] = [];
	const add = (part: Part<T | Value>, source: Expression | null | undefined): number => {
		sources.push(source);
		return parts.push(part) - 1;
	};
	let waits = false;
	const given: (Part<T> | number)[] = items.map((item, i) => {
		const e = item.source;
		if (e && i < last && item.reads !== 'now') {
			if (item.reads === 'place' ? isPlain(ctx, e) : isInert(ctx, e)) {
				waits = true;
				return item.compile();
			}
			const inner = item.reads === 'late' ? callsIn(ctx, e, []) : [];
			if (inner.length > 0 && inner[0] !== e) {
				waits = true;
				for (const call of inner) add(hoist(x, call), call);
				const rest = item.compile();
				for (const call of inner) x.hoisted.delete(call);
				return rest;
			}
		}
		return add(item.compile(), e);
	});
	if (!waits) return null;
	const finish = (f: Frame, ran: readonly (T | Value)[]): MaybePromise<T[]> => {
		const out: T[] = [];
		const from = (start: number): MaybePromise<T[]> => {
			for (let i = start; i < given.length; i++) {
				const g = given[i] as Part<T> | number;
				if (typeof g === 'number') {
					out[i] = ran[g] as T;
					continue;
				}
				const r = g(f);
				if (r instanceof Promise)
					return r.then((v) => {
						out[i] = v;
						return from(i + 1);
					});
				out[i] = r;
			}
			return out;
		};
		return from(0);
	};
	return { parts, sources, finish };
}

/** Compiles `call` to run ahead of the expression around it, which then finds its result. */
function hoist(x: Compiler, call: Expression): Eval {
	const value = x.value(call);
	x.hoisted.set(call, (f) => f.results.get(call) ?? EMPTY);
	return (f) =>
		andThen(value(f), (v) => {
			f.results.set(call, v);
			return v;
		});
}
