// What a statement has already evaluated while it evaluates the rest. An operand is no variable, so
// nothing counts it: in `Take o, Next()`, a Next that empties `o` would drop the last reference to
// the object on its way to Take. An argument list, and a call on an object, therefore hold what
// they have so far while code of the program or of a host may run.
import { forEachChild, type Expression } from '../../lang/index';
import { vArr, vUdt, type Ref, type Value } from '../../runtime/index';
import type { MaybePromise, MaybeValue } from '../async';
import type { Frame } from '../frame';
import { isHeld, release, retain } from '../objects/lifetime';
import { ElementRef, FieldRef, TempCell } from '../storage';
import { collect, type Part } from './collect';
import type { CompileContext } from './context';
import type { Eval } from './types';

const known = new WeakMap<object, WeakMap<object, boolean>>();

/** Whether evaluating `e` may run a procedure, a Class_Initialize or a host's code. */
export function runsCode(ctx: CompileContext, e: Expression): boolean {
	let answers = known.get(ctx.program);
	if (!answers) known.set(ctx.program, (answers = new WeakMap()));
	let answer = answers.get(e);
	if (answer === undefined) {
		answer = calls(ctx, e);
		// Depth is bounded by the parser's nesting limit.
		forEachChild(e, (child) => {
			answer = runsCode(ctx, child as Expression) || answer;
		});
		answers.set(e, answer);
	}
	return answer;
}

function calls(ctx: CompileContext, e: Expression): boolean {
	if (e.kind === 'New') return true;
	if (e.kind === 'CallOrIndex') {
		const inv = ctx.invocation(e);
		if (inv?.kind === 'library') return inv.entry.async === true;
		return inv !== undefined && inv.kind !== 'index';
	}
	if (e.kind !== 'Name' && e.kind !== 'MemberAccess' && e.kind !== 'DictionaryAccess') return false;
	const b = ctx.binding(e)?.kind;
	return b === 'procedure' || b === 'member' || b === 'dynamic';
}

/** What of an evaluated operand has to be held: nothing for a scalar or a plain variable. */
function toHold(x: Value | Ref | null | undefined): Value | undefined {
	if (!x) return undefined;
	if (x instanceof TempCell) return isHeld(x.value) ? x.value : undefined;
	if (x instanceof ElementRef) return vArr(x.array);
	if (x instanceof FieldRef) return vUdt(x.udt);
	return 'get' in x || !isHeld(x) ? undefined : x;
}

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

/** The evaluation of an argument list, which holds the arguments that come before a call. */
export function collector<T extends Value | Ref | null | undefined>(
	ctx: CompileContext,
	parts: readonly Part<T>[],
	sources: readonly (Expression | null | undefined)[],
): (f: Frame) => MaybePromise<T[]> {
	const last = heldUntil(ctx, sources);
	if (last === 0) return (f) => collect(parts, f);
	return (f) => {
		const held: Value[] = [];
		return letGo(held, () => gather(parts, f, [], (x, i) => i < last && hold(x, held)));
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

function hold(x: Value | Ref | null | undefined, held: Value[]): void {
	const v = toHold(x);
	if (!v) return;
	retain(v);
	held.push(v);
}

const quiet = new WeakSet<Eval>();

/** Notes about `value`, compiled from `e`, whether evaluating it may run code. */
export function noted(ctx: CompileContext, e: Expression, value: Eval): Eval {
	if (!runsCode(ctx, e)) quiet.add(value);
	return value;
}

/** Whether what a call evaluates after its object, its arguments or a value, may run code. */
export const mayDrop = (
	ctx: CompileContext,
	args: readonly (Expression | null | undefined)[],
	value: Eval | undefined,
): boolean => (value !== undefined && !quiet.has(value)) || args.some((e) => e && runsCode(ctx, e));

/** Runs a call on `v`, an object already evaluated, while its arguments may still drop it. */
export function whileHeld(v: Value, work: () => MaybeValue): MaybeValue {
	if (!isHeld(v)) return work();
	retain(v);
	return letGo([v], work);
}

function letGo<T>(held: readonly Value[], work: () => MaybePromise<T>): MaybePromise<T> {
	const end = (): void => {
		for (const v of held) release(v);
	};
	let r: MaybePromise<T>;
	try {
		r = work();
	} catch (e) {
		end();
		throw e;
	}
	if (r instanceof Promise) return r.finally(end);
	end();
	return r;
}
