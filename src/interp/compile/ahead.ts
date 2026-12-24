// What Office works out before a statement starts (conformance case arguments_ahead). An early-bound
// call has its arguments ready before anything else of the statement runs, when one that calls
// something is not the last operand it takes: `x = A() + F(B(), 1)` runs B, A, then F. An omitted
// argument is an operand, and so is a method's object, but only next to two parameters. Elements of
// a ParamArray, the items of Print and the condition of `Loop Until` run where they stand.
import type { Argument, Expression, Statement } from '../../lang/index';
import { forEachChild } from '../../lang/index';
import { EMPTY, type Value } from '../../runtime/index';
import type { Invocation } from '../../semantic/index';
import { andThen } from '../async';
import type { Frame } from '../frame';
import { whileAllHeld } from '../holding';
import { collect } from './collect';
import type { CompileContext } from './context';
import { callsIn } from './deferred';
import { callsCode, isCall } from './held';
import type { ExpressionCompiler } from './expressions';
import type { Compiler, Eval } from './types';

type Call = Extract<Invocation, { kind: 'call' | 'library' }>;

const isEarly = (inv: Invocation | undefined): inv is Call =>
	inv?.kind === 'call' || inv?.kind === 'library';

/** The arguments of a call that are ready before the statement starts. */
function early(ctx: CompileContext, target: Expression, inv: Call): readonly Expression[] {
	const { params } = inv.site;
	if (params.length < 2) return [];
	const b = ctx.binding(target);
	const own = b?.kind === 'procedure' && b.receiver === 'object';
	return (own ? params : params.slice(0, -1)).flatMap((a) => (a?.expression ? [a.expression] : []));
}

/** Collects in `out`, in order, the calls of `e` that run ahead. */
function find(x: Compiler, e: Expression, out: Expression[]): void {
	const { ctx } = x;
	if (!callsCode(ctx, [e], undefined)) return;
	const inv = e.kind === 'CallOrIndex' ? ctx.invocation(e) : undefined;
	if (e.kind !== 'CallOrIndex' || !isEarly(inv))
		return forEachChild(e, (child) => find(x, child as Expression, out));
	hoistable(x, early(ctx, e.target, inv), out);
	const done = new Set(out);
	for (const a of e.args) if (a.value && !done.has(a.value)) find(x, a.value, out);
	find(x, e.target, out);
}

function hoistable(x: Compiler, args: readonly Expression[], out: Expression[]): void {
	for (const arg of args)
		for (const call of callsIn(x.ctx, arg, [])) {
			if (!callsCode(x.ctx, [call], undefined)) continue;
			const inner = out.length;
			find(x, call, out);
			// An element of an array is passed itself: only its subscripts can run ahead.
			if (!x.isVariable(call)) out.push(call);
			else if (out.length === inner && call.kind === 'CallOrIndex')
				hoistable(
					x,
					call.args.flatMap((a) => (a.value ? [a.value] : [])),
					out,
				);
		}
}

/** The calls of `e` in the order they run in otherwise. */
function natural(ctx: CompileContext, e: Expression, out: Expression[]): void {
	if (!callsCode(ctx, [e], undefined)) return;
	if (e.kind === 'CallOrIndex') {
		for (const a of e.args) if (a.value) natural(ctx, a.value, out);
		natural(ctx, e.target, out);
	} else forEachChild(e, (child) => natural(ctx, child as Expression, out));
	if (isCall(ctx, e)) out.push(e);
}

/** Whether running `ahead` first changes the order of anything in `roots`. */
function reorders(
	ctx: CompileContext,
	ahead: readonly Expression[],
	roots: readonly Expression[],
): boolean {
	const list = (from: readonly Expression[]): Expression[] => {
		const out: Expression[] = [];
		for (const e of from) natural(ctx, e, out);
		return [...new Set(out)];
	};
	const usual = list(roots);
	return list(ahead).some((e, i) => usual[i] !== e);
}

/** Compiles with `work` a statement whose operands, in the order they run in, are `roots`. */
function compiled(
	x: Compiler,
	ahead: readonly Expression[],
	/** Undefined where the order depends on the kind of target. */
	roots: readonly Expression[] | undefined,
	work: () => Eval,
): Eval {
	if (ahead.length === 0 || (roots && !reorders(x.ctx, ahead, roots))) return work();
	const parts = ahead.map((call): Eval => {
		const value = x.value(call);
		x.hoisted.set(call, (f) => f.results.get(call) ?? EMPTY);
		return value;
	});
	const rest = work();
	for (const call of ahead) x.hoisted.delete(call);
	return (f: Frame) => {
		const held: Value[] = [];
		const steps = parts.map(
			(part, i) => (g: Frame) =>
				andThen(
					whileAllHeld(held, () => part(g)),
					(v) => {
						g.results.set(ahead[i] as Expression, v);
						held.push(v);
						return v;
					},
				),
		);
		return andThen(collect(steps, f), () => whileAllHeld(held, () => rest(f)));
	};
}

const skips = (x: Compiler, e: readonly (Expression | null | undefined)[]): boolean =>
	x.ctx.module.basic === true || !callsCode(x.ctx, e, undefined);

/** An expression that is evaluated on its own: a condition, a bound. */
function whole(x: Compiler, e: Expression, work: () => Eval): Eval {
	if (skips(x, [e])) return work();
	const ahead: Expression[] = [];
	find(x, e, ahead);
	return compiled(x, ahead, [e], work);
}

/** The simple value of an expression that is evaluated on its own. */
export const scalarAlone = (x: ExpressionCompiler, e: Expression): Eval =>
	whole(x, e, () => x.scalar(e));

export const valueAlone = (x: ExpressionCompiler, e: Expression): Eval =>
	whole(x, e, () => x.value(e));

/** `target = value` or `Set target = value`. */
export function store(x: Compiler, target: Expression, value: Expression, work: () => Eval): Eval {
	if (skips(x, [value, target])) return work();
	const inv = target.kind === 'CallOrIndex' ? x.ctx.invocation(target) : undefined;
	const ahead: Expression[] = [];
	const property = target.kind === 'CallOrIndex' && inv?.kind === 'call' && !inv.indexResult;
	const args = property ? target.args.flatMap((a) => (a.value ? [a.value] : [])) : [];
	for (const e of property ? args : [target]) find(x, e, ahead);
	find(x, value, ahead);
	// The value is a Property Let's last argument: the others are ready ahead only if something is.
	if (property && ahead.length > 0) {
		const all: Expression[] = [];
		hoistable(x, args, all);
		find(x, value, all);
		return compiled(x, all, undefined, work);
	}
	return compiled(x, ahead, callsCode(x.ctx, [target], undefined) ? undefined : [value], work);
}

/** A call as a statement. */
export function called(
	x: Compiler,
	s: Statement,
	callee: Expression,
	args: readonly Argument[],
	work: () => Eval,
): Eval {
	const given = args.flatMap((a) => (a.value ? [a.value] : []));
	if (skips(x, given)) return work();
	const inv = x.ctx.invocation(s);
	const ahead: Expression[] = [];
	if (isEarly(inv)) hoistable(x, early(x.ctx, callee, inv), ahead);
	const done = new Set(ahead);
	for (const e of given) if (!done.has(e)) find(x, e, ahead);
	return compiled(x, [...new Set(ahead)], [...given, callee], work);
}
