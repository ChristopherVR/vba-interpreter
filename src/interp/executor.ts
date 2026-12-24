// Runs a frame's instructions. The loop is synchronous; the first instruction that answers with a
// Promise moves the rest of the activation onto an async loop (and its callers with it, as their
// call expressions then see a Promise). An error goes to the frame's On Error state, which either
// gives the instruction to continue at or rethrows to the caller.
import { collectTerminations, toVbaError, VbaAbort, VbaRuntimeError } from '../runtime/index';
import { TempCell } from './storage';
import type { HostEvent } from './services';
import type { MaybePromise } from './async';
import { nextOf } from './error-handler';
import { jumpedTo, type Frame } from './frame';
import type { RunContext } from './run-context';
import { MAX_STACK_FRAMES, isTrappable } from '../exec/outcome';

/** Adds this frame to the call stack of an error that leaves it. */
function note(f: Frame, e: unknown, pc: number): void {
	if (typeof e !== 'object' || e === null) return;
	const instr = f.code.code[pc];
	let stack = f.run.stacks.get(e);
	if (!stack) {
		stack = [];
		f.run.stacks.set(e, stack);
	}
	if (stack.length >= MAX_STACK_FRAMES) return;
	stack.push({
		module: f.code.bound.module.name,
		procedure: f.code.bound.name,
		line: instr?.line ?? 0,
		column: instr?.column ?? 0,
	});
}

/** The instruction to continue at after an error, or a rethrow. */
function recover(f: Frame, e: unknown, pc: number): number {
	if (!isTrappable(e)) throw e;
	try {
		if (f.handler.mode === 'goto0' || f.handler.handling) throw e;
		if (typeof e === 'object' && e !== null) {
			// Errors VBA does not let this frame trap: recursive GoSub out of stack space, an error
			// that left an event handler.
			const only = f.run.untrappable.get(e);
			if (only === null || only === f) throw e;
		}
		f.erl = f.line;
		const next = f.handler.trap(
			e instanceof RangeError ? toVbaError(e) : e,
			pc,
			f.session.err,
			nextOf(f.code.code, pc),
		);
		return jumpedTo(f, next, pc);
	} catch (thrown) {
		note(f, thrown, pc);
		throw thrown;
	}
}

/**
 * Runs Class_Terminate of the objects whose last reference went during the statement that just
 * ended in a frame at call depth `depth` (or in its callees). A Terminate that waits on its host
 * makes the caller wait too; its errors do not reach the caller.
 */
export function collectGarbage(run: RunContext, depth = 0, since = 0): MaybePromise<void> {
	return collectTerminations(
		run.terminations,
		depth,
		since,
		run.session.err,
		(o) => o.terminate(run),
		(e) => !isTrappable(e),
		run.session,
	);
}

const collected = (f: Frame): MaybePromise<void> => {
	f.letGo();
	return f.run.terminations.size > 0 ? collectGarbage(f.run, f.depth, f.since) : undefined;
};

// Out of the loop below, where a closure would cost every instruction a scope of its own.
const giving = <T>(done: Promise<void>, value: T): Promise<T> => done.then(() => value);
const failing = (done: Promise<void>, e: unknown): Promise<never> =>
	done.then(() => {
		throw e;
	});

/** Runs a frame's instructions from `from`. */
export function execute(f: Frame, from = 0): MaybePromise<void> {
	const code = f.code.code;
	const run = f.run;
	const { guard, terminations } = run;
	// Set when the run starts, before its first frame.
	const watched = run.debugger;
	let pc = from;
	while (pc < code.length) {
		if (guard.step()) return resume(f, pc);
		if (watched) {
			const before = watched.before(pc);
			if (before) return continueAsync(f, pc, { before });
		}
		let r: MaybePromise<number | undefined>;
		try {
			r = (code[pc] as (typeof code)[number]).run(f);
		} catch (e) {
			// What the failed statement made and dropped goes before its error reaches Err.
			const g = isTrappable(e) ? collected(f) : undefined;
			if (g) return continueAsync(f, pc, failing(g, e));
			pc = recover(f, e, pc);
			continue;
		}
		if (typeof r === 'object') return continueAsync(f, pc, r);
		if (watched) {
			const after = watched.after();
			if (after) return continueAsync(f, pc, { after, value: r });
		}
		if (f.kept) f.letGo();
		if (terminations.size > 0) {
			const g = collectGarbage(run, f.depth, f.since);
			if (g instanceof Promise) return continueAsync(f, pc, giving(g, r));
		}
		pc = r === undefined ? pc + 1 : r;
	}
	return undefined;
}

/** Yields to the event loop, then goes on at `pc`. */
async function resume(f: Frame, pc: number): Promise<void> {
	await pause(f.run);
	return execute(f, pc);
}

// No separate run or re-entrant call while the host is still busy. Each
// nested edit drains its own notifications before the outer handler resumes.
async function deliverEvents(run: RunContext, events: readonly HostEvent[]): Promise<void> {
	const limit = Math.min(64, run.guard.limits.maxArrayElements);
	if (events.length > limit) throw new VbaRuntimeError(7);
	const { host, program } = run.services;
	for (const first of events) {
		const key = first.module.toLowerCase();
		const owner = host.documentObjects.get(key);
		const module = program.module(first.module);
		if (!owner || module?.kind !== 'document') continue;
		let e: HostEvent | undefined = first;
		while (e) {
			if (e.module.toLowerCase() !== key) throw new VbaRuntimeError(5);
			if (e.args.length > limit) throw new VbaRuntimeError(7);
			const proc = module.handler(e.prefix ?? owner.typeName(), e.event);
			if (proc) {
				const args = e.args.slice(0, proc.params.length).map((value) => new TempCell(value));
				try {
					await run.services.invoke(proc, args, [], null, run);
				} catch (error) {
					if (error && typeof error === 'object') run.untrappable.set(error, null);
					throw error;
				}
			}
			if (!e.next) break;
			if (++run.hostContinuations > 4096)
				throw new VbaAbort('limit', 'Too many host event continuations');
			if (run.guard.step()) await pause(run);
			run.guard.poll();
			e = await run.park(run.guard.wait(e.next()));
		}
	}
}

// A debugger wait is not an async host instruction. Resume exactly once at the
// already-metered instruction (or just after it), without consuming host events.
type Pending =
	| Promise<number | undefined>
	| { before: Promise<void> }
	| { after: Promise<void>; value: number | undefined };

async function continueAsync(f: Frame, at: number, pending: Pending): Promise<void> {
	const code = f.code.code;
	const run = f.run;
	const guard = run.guard;
	let pc = at;
	let r: MaybePromise<number | undefined>;
	if (pending instanceof Promise) r = pending;
	else if ('after' in pending) {
		await pending.after;
		r = pending.value;
	} else {
		await pending.before;
		guard.poll();
		try {
			r = (code[pc] as (typeof code)[number]).run(f);
		} catch (e) {
			r = Promise.reject(e);
		}
	}
	for (;;) {
		try {
			const next = r instanceof Promise ? await run.park(guard.wait(r), true) : r;
			if (r instanceof Promise && run.services.host.takeHostEvents) {
				const events = run.services.host.takeHostEvents();
				if (events.length) await deliverEvents(run, events);
			}
			const after = run.debugger?.after();
			if (after) await after;
			f.letGo();
			if (run.terminations.size > 0) await collectGarbage(run, f.depth, f.since);
			pc = next === undefined ? pc + 1 : next;
		} catch (e) {
			if (isTrappable(e)) await collected(f);
			pc = recover(f, e, pc);
		}
		if (pc >= code.length) return;
		try {
			if (guard.step()) await pause(run);
			const before = run.debugger?.before(pc);
			if (before) {
				await before;
				guard.poll();
			}
			r = (code[pc] as (typeof code)[number]).run(f);
		} catch (e) {
			r = Promise.reject(e);
		}
	}
}

/** Yields to the event loop; cancel and the time limit end the run (On Error cannot trap them). */
function pause(run: RunContext): Promise<void> {
	return run.park(run.guard.pause());
}
