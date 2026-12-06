// Runs a frame's instructions. The loop is synchronous; the first instruction that answers with a
// Promise moves the rest of the activation onto an async loop (and its callers with it, as their
// call expressions then see a Promise). An error goes to the frame's On Error state, which either
// gives the instruction to continue at or rethrows to the caller.
import { VbaAbort, toVbaError } from '../runtime/index';
import type { MaybePromise } from './async';
import { nextOf } from './error-handler';
import type { Frame } from './frame';
import type { RunContext } from './run-context';
import { StopSignal } from './signals';

/** Notes where an error that leaves this frame was raised, unless a callee already did. */
function note(f: Frame, e: unknown, pc: number): void {
	if (typeof e !== 'object' || e === null || f.run.origins.has(e)) return;
	const instr = f.code.code[pc];
	f.run.origins.set(e, { module: f.code.bound.module.name, line: instr?.line ?? 0 });
}

/** The instruction to continue at after an error, or a rethrow. */
function recover(f: Frame, e: unknown, pc: number): number {
	if (e instanceof VbaAbort || e instanceof StopSignal) throw e;
	try {
		if (f.handler.mode === 'goto0' || f.handler.handling) throw e;
		f.erl = f.line;
		return f.handler.trap(
			e instanceof RangeError ? toVbaError(e) : e,
			pc,
			f.session.err,
			nextOf(f.code.code, pc),
		);
	} catch (thrown) {
		note(f, thrown, pc);
		throw thrown;
	}
}

/**
 * Runs Class_Terminate of the objects whose last reference went during the statement that just
 * ended in a frame at call depth `depth` (or in its callees).
 */
export function collectGarbage(run: RunContext, depth = 0): void {
	const queue = run.terminations;
	const due = queue.filter((t) => t.depth >= depth);
	if (due.length === 0) return;
	const keep = queue.filter((t) => t.depth < depth);
	queue.length = 0;
	queue.push(...keep);
	for (const { o } of due) {
		try {
			const r = o.terminate(run);
			if (r instanceof Promise) r.catch(() => undefined);
		} catch (e) {
			if (e instanceof VbaAbort || e instanceof StopSignal) throw e;
		}
	}
}

export function execute(f: Frame): MaybePromise<void> {
	const code = f.code.code;
	const run = f.run;
	const guard = run.guard;
	let pc = 0;
	while (pc < code.length) {
		guard.step();
		let r: MaybePromise<number | undefined>;
		try {
			r = (code[pc] as (typeof code)[number]).run(f);
		} catch (e) {
			pc = recover(f, e, pc);
			continue;
		}
		if (r instanceof Promise) return continueAsync(f, pc, r);
		if (run.terminations.length > 0) collectGarbage(run, f.depth);
		pc = r === undefined ? pc + 1 : r;
	}
	return undefined;
}

async function continueAsync(
	f: Frame,
	at: number,
	pending: Promise<number | undefined>,
): Promise<void> {
	const code = f.code.code;
	const run = f.run;
	const guard = run.guard;
	let pc = at;
	let r: MaybePromise<number | undefined> = pending;
	for (;;) {
		try {
			const next = r instanceof Promise ? await guard.wait(r) : r;
			if (run.terminations.length > 0) collectGarbage(run, f.depth);
			pc = next === undefined ? pc + 1 : next;
		} catch (e) {
			pc = recover(f, e, pc);
		}
		if (pc >= code.length) return;
		guard.step();
		try {
			r = (code[pc] as (typeof code)[number]).run(f);
		} catch (e) {
			r = Promise.reject(e);
		}
	}
}
