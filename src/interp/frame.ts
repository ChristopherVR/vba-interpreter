// One activation of a procedure: its storage, `Me`, With subjects, loop state, GoSub returns and
// error handler. Compiled closures read and write through it.
import {
	ForEachCursor,
	type Ref,
	type Value,
	type VbaObject,
	type VbaSession,
} from '../runtime/index';
import type { CompiledProcedure } from './compile/types';
import { ErrorHandlerState } from './error-handler';
import type { ClassInstance } from './objects/class-instance';
import type { RunContext } from './run-context';

export class Frame {
	/** The subject of each With block, by block id: undefined outside the block (error 91). */
	readonly with: (Value | undefined)[] = [];
	/** The storage of a With block over a user-defined type: `.X` reads and writes the variable. */
	readonly withRefs: (Ref | undefined)[] = [];
	/** Per-loop state (For limits and step, For Each iterators), by loop id. */
	readonly loops: unknown[] = [];
	/** Return points of GoSub. */
	readonly gosub: number[] = [];
	readonly handler = new ErrorHandlerState();
	/** The call depth of this activation (Class_Terminate checks use it). */
	readonly depth: number;
	/** The termination queue's mark when the activation began. */
	readonly since: number;
	/** The last line number passed (Erl reads it after an error). */
	line = 0;
	/** Erl: the line number before the statement that raised the trapped error. */
	erl = 0;

	constructor(
		readonly code: CompiledProcedure,
		readonly run: RunContext,
		/** Parameters, the result and locals (see `BoundProcedure.frameSize`). */
		readonly slots: Ref[],
		/** `Me`: a class instance, a document's host object, or null in a standard module. */
		readonly me: VbaObject | null,
		readonly instance: ClassInstance | null,
		/** The procedure's Static locals (per instance in a class module). */
		readonly statics: Ref[],
	) {
		this.depth = run.guard.depth;
		this.since = run.terminations.mark;
	}

	get session(): VbaSession {
		return this.run.session;
	}
}

/** Ends the For Each loop of block `id`, if one is open (unlocks its array). */
export function closeCursor(f: Frame, id: number): void {
	const c = f.loops[id];
	if (c instanceof ForEachCursor) c.close();
	f.loops[id] = undefined;
}

/**
 * A jump to `pc`, by GoTo, Return or Resume or to an error handler, may leave For Each loops without
 * ending them, or go back into one.
 */
export function jumpedTo(f: Frame, pc: number, from: number): number {
	for (const c of f.loops) if (c instanceof ForEachCursor) c.jumped(pc, from);
	return pc;
}

/** Ends every open For Each loop of a frame (the procedure is left). */
export function closeCursors(f: Frame): void {
	for (const c of f.loops) if (c instanceof ForEachCursor) c.close();
}
