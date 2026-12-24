// What a statement has already evaluated while it evaluates the rest. An operand is no variable, so
// nothing counts it: in `Take o, Next()`, a Next that empties `o` would drop the last reference to
// the object on its way to Take. An argument list, and a call on an object, therefore hold what
// they have so far while code of the program or of a host may run.
import { forEachChild, type Expression } from '../../lang/index';
import type { Ref, Value } from '../../runtime/index';
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';
import { hold, letGo } from '../holding';
import { TempCell } from '../storage';
import { collect, type Part } from './collect';
import type { CompileContext } from './context';
import type { Eval } from './types';

/** Whether an evaluation runs code: only when an object's default member is read, or surely. */
type Runs = 0 | 1 | 2;
const NOTHING: Runs = 0;
const DEFAULT: Runs = 1;
const CODE: Runs = 2;

const known = new WeakMap<object, WeakMap<object, Runs>>();

function runs(ctx: CompileContext, e: Expression): Runs {
	let answers = known.get(ctx.program);
	if (!answers) known.set(ctx.program, (answers = new WeakMap()));
	let answer = answers.get(e);
	if (answer === undefined) {
		answer = calls(ctx, e);
		// Depth is bounded by the parser's nesting limit.
		forEachChild(e, (child) => {
			answer = Math.max(runs(ctx, child as Expression), answer as Runs) as Runs;
		});
		answers.set(e, answer);
	}
	return answer;
}

/** Whether evaluating `e` may run a procedure, a Class_Initialize or a host's code. */
export const runsCode = (ctx: CompileContext, e: Expression): boolean => runs(ctx, e) !== NOTHING;

/** Whether what `e` gives may be an object, whose default member is read for its value. */
const mayAsk = (ctx: CompileContext, e: Expression | null | undefined): boolean => {
	if (!e) return false;
	const { kind } = ctx.typeOf(e);
	return kind === 'variant' || kind === 'object';
};

const asks = (ctx: CompileContext, ...operands: readonly (Expression | null | undefined)[]): Runs =>
	operands.some((e) => mayAsk(ctx, e)) ? DEFAULT : NOTHING;

function calls(ctx: CompileContext, e: Expression): Runs {
	if (e.kind === 'New') return CODE;
	if (e.kind === 'Binary') return e.operator === 'Is' ? NOTHING : asks(ctx, e.left, e.right);
	if (e.kind === 'Unary') return asks(ctx, e.operand);
	if (e.kind === 'CallOrIndex') {
		const inv = ctx.invocation(e);
		switch (inv?.kind) {
			case undefined:
				return NOTHING;
			case 'index':
				return asks(ctx, ...e.args.map((a) => a.value));
			case 'library':
				if (inv.entry.async === true) return CODE;
				return asks(ctx, ...e.args.map((a) => a.value));
			case 'dynamic':
				return DEFAULT;
			default:
				return CODE;
		}
	}
	if (e.kind !== 'Name' && e.kind !== 'MemberAccess' && e.kind !== 'DictionaryAccess')
		return NOTHING;
	const b = ctx.binding(e);
	switch (b?.kind) {
		case 'procedure':
		case 'member':
		case 'dynamic':
		case 'class':
			return CODE;
		case 'variable':
			return b.symbol.isNew ? CODE : NOTHING;
		case 'udtField':
			return b.field.isNew ? CODE : NOTHING;
		default:
			return NOTHING;
	}
}

/** Whether `e` itself, not only a part of it, runs code. */
export const isCall = (ctx: CompileContext, e: Expression): boolean => calls(ctx, e) === CODE;

/** The place of the last argument that may run code, or 0 when none before it needs holding. */
export function heldUntil(
	ctx: CompileContext,
	sources: readonly (Expression | null | undefined)[],
): number {
	let last = sources.length - 1;
	while (last > 0 && !(sources[last] && runsCode(ctx, sources[last] as Expression))) last--;
	const holds = (e: Expression | null | undefined) => e && ctx.typeOf(e).kind !== 'scalar';
	return last > 0 && sources.slice(0, last).some(holds) ? last : 0;
}

/** The value an argument list made itself. */
const made = (x: Value | Ref | null | undefined): Value | undefined => {
	if (!x) return undefined;
	if (!('get' in x)) return x;
	return x instanceof TempCell ? x.value : undefined;
};

/**
 * A later argument failed: what is in an array the list made goes after the argument that follows
 * it, and what an unfinished array was to hold goes last (conformance case failed_arguments).
 */
function reorder(
	f: Frame,
	out: readonly (Value | Ref | null | undefined)[],
	intoArray: boolean,
): void {
	const { terminations } = f.run;
	if (terminations.size === 0) return;
	const values = out.map(made);
	if (intoArray) return terminations.follow(values.filter((v) => v !== undefined));
	values.forEach((v, i) => {
		const next = values[i + 1];
		if (v?.vt === 8192 && next) terminations.follow(v.v.data, [next]);
	});
}

/** The evaluation of an argument list, which holds the arguments that come before a call. */
export function collector<T extends Value | Ref | null | undefined>(
	ctx: CompileContext,
	parts: readonly Part<T>[],
	sources: readonly (Expression | null | undefined)[],
	/** The list makes an array (`Array(...)`). */
	intoArray = false,
): (f: Frame) => MaybePromise<T[]> {
	const last = heldUntil(ctx, sources);
	if (last === 0) return (f) => collect(parts, f);
	return (f) => {
		const held: Value[] = [];
		const out: T[] = [];
		const failed = (e: unknown): never => {
			reorder(f, out, intoArray);
			throw e;
		};
		return letGo(held, () => {
			let r: MaybePromise<T[]>;
			try {
				r = gather(parts, f, out, (x, i) => i < last && hold(x, held));
			} catch (e) {
				return failed(e);
			}
			return r instanceof Promise ? r.catch(failed) : r;
		});
	};
}

/** `collect` with a look at each result before the next part runs. */
function gather<T>(
	parts: readonly Part<T>[],
	f: Frame,
	out: T[],
	seen: (x: T, i: number) => void,
): MaybePromise<T[]> {
	for (let i = out.length; i < parts.length; i++) {
		const r = (parts[i] as Part<T>)(f);
		if (r instanceof Promise)
			return r.then((x) => {
				seen(x, i);
				out.push(x);
				return gather(parts, f, out, seen);
			});
		seen(r, i);
		out.push(r);
	}
	return out;
}

const evaluations = new WeakMap<Eval, Runs>();

/** Notes about `value`, compiled from `e`, whether evaluating it may run code. */
export function noted(ctx: CompileContext, e: Expression, value: Eval): Eval {
	evaluations.set(value, runs(ctx, e));
	return value;
}

/** Notes that `converted` runs what `value` runs, and default members. */
export function notedAs(value: Eval, converted: Eval): Eval {
	evaluations.set(converted, Math.max(evaluations.get(value) ?? CODE, DEFAULT) as Runs);
	return converted;
}

function most(
	ctx: CompileContext,
	args: readonly (Expression | null | undefined)[],
	value: Eval | undefined,
): Runs {
	let answer = value ? (evaluations.get(value) ?? CODE) : NOTHING;
	for (const e of args) if (e) answer = Math.max(answer, runs(ctx, e)) as Runs;
	return answer;
}

/** Whether what a call evaluates after its object, its arguments or a value, may run code. */
export const mayDrop = (...given: Parameters<typeof most>): boolean => most(...given) !== NOTHING;

/** `mayDrop` by more than the default member of an object where a Variant usually has an array. */
export const callsCode = (...given: Parameters<typeof most>): boolean => most(...given) === CODE;
