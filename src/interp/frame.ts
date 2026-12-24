// One activation of a procedure: its storage, `Me`, With subjects, loop state, GoSub returns and
// error handler. Compiled closures read and write through it.
import {
	ForEachCursor,
	type Ref,
	type Value,
	type VbaArray,
	type VbaObject,
	type VbaSession,
} from '../runtime/index';
import type { CompiledProcedure } from './compile/types';
import { ErrorHandlerState } from './error-handler';
import type { ClassInstance } from './objects/class-instance';
import { release, retain } from './objects/lifetime';
import type { RunContext } from './run-context';

export class Frame {
	/** The subject of each With block, by block id: undefined outside the block (error 91). */
	with: (Value | undefined)[] | undefined;
	/** The storage of a With block over a user-defined type: `.X` reads and writes the variable. */
	withRefs: (Ref | undefined)[] | undefined;
	/** Per-loop state (For limits and step, For Each iterators), by loop id. */
	readonly loops: unknown[] = [];
	/** Results of calls that run ahead of the expression around them (compile/deferred.ts). */
	/** Results of the statement's calls that something else held too when they returned. */
	kept: { readonly v: Value; readonly order: number; rank: number }[] | undefined;
	/** Arrays in Variants that an argument list being evaluated has locked. */
	locking: VbaArray[] | undefined;
	private ran: Map<object, Value> | undefined;
	/** Return points of GoSub. */
	gosub: number[] | undefined;
	readonly handler = new ErrorHandlerState();
	/** The call depth of this activation (Class_Terminate checks use it). */
	readonly depth: number;
	/** The termination queue's mark when the activation began. */
	readonly since: number;
	/** The last line number passed (Erl reads it after an error). */
	line = 0;
	/** Erl: the line number before the statement that raised the trapped error. */
	erl = 0;

	private groups: Map<number, Value> | undefined;

	constructor(
		readonly code: CompiledProcedure,
		readonly run: RunContext,
		/** Parameters, the result and locals (see `BoundProcedure.frameSize`). */
		readonly slots: Ref[],
		/** `Me`: a class instance, a document's host object, or null in a standard module. */
		readonly me: VbaObject | null,
		readonly instance: ClassInstance | null,
		/** The procedure's Static locals (per instance in a class module). */
		readonly statics: readonly Ref[],
	) {
		this.depth = run.guard.depth;
		this.since = run.terminations.mark;
	}

	/** Collects an object the statement made before (0) or after (2) its others (1). */
	rank(v: Value, rank: number): void {
		this.run.terminations.rank(v, rank);
		if (this.kept && v.vt === 9)
			for (const k of this.kept) if (k.v.vt === 9 && k.v.v === v.v) k.rank = rank;
	}

	/** Holds the result of a call until the statement ends. */
	keep(v: Value): void {
		const { limits } = this.run.guard;
		this.kept ??= [];
		// A statement has no more calls than source text; the bound guards a host's.
		if (this.kept.length >= limits.maxArrayElements) return;
		retain(v);
		this.kept.push({ v, order: this.run.terminations.mark, rank: 1 });
	}

	/** The statement has ended: what only it still held goes, in the order it was returned. */
	letGo(): void {
		const { kept } = this;
		if (!kept) return;
		this.kept = undefined;
		for (const { v, order, rank } of kept) {
			this.run.releasing = order;
			release(v);
			this.run.terminations.rank(v, rank);
		}
		this.run.releasing = undefined;
	}

	/** Holds the group of a For Each that no variable holds until that loop starts again. */
	holdGroup(id: number, group: Value): void {
		retain(group);
		const before = (this.groups ??= new Map()).get(id);
		this.groups.set(id, group);
		if (before) release(before);
	}

	/** The procedure ends: what its For Each loops held goes before its variables. */
	dropGroups(): void {
		if (this.groups) for (const group of this.groups.values()) release(group);
		this.groups = undefined;
	}

	get results(): Map<object, Value> {
		return (this.ran ??= new Map());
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
