// Looking into a paused run: every variable of a frame with one level of its contents, expressions
// evaluated in the frame's scope, and assignments to its variables. Unlike the snapshot, `evaluate`
// and `assign` run program and host code (a Property Get, a host member, a function call), inside
// the paused run and within its limits. Breakpoints and steps are off meanwhile.
import { VbaCompileError, VbaStop, isTrappable } from '../exec/outcome';
import { VbaAbort, toVbaError, typeNameOf, type Ref } from '../runtime/index';
import { bindWatch } from '../semantic/index';
import { describe, type ActiveFrame, type DebugMember, type DebugValue } from './debug-snapshot';
import type { MaybeValue } from './async';
import type { RunContext } from './run-context';

/** What an evaluation gave, or why it gave nothing: a compile error has no `number`. */
export type DebugResult =
	| { readonly ok: true; readonly result: DebugValue }
	| { readonly ok: false; readonly number?: number; readonly message: string };

/**
 * Looks into and changes a paused run. It works until the debugger sends its command; frames are
 * counted as in `DebugPause.stack`, from 0 for the innermost one.
 */
export interface DebugInspector {
	/** Every variable of a frame, containers with their first members. Runs no code. */
	variables(frame?: number): readonly DebugMember[];
	/** The value of an expression in the frame's scope. It may call the program and the host. */
	evaluate(expression: string, frame?: number): Promise<DebugResult>;
	/** Runs one assignment in the frame's scope: `x = 5`, `Set o = Nothing`, `a(1).Name = "x"`. */
	assign(statement: string, frame?: number): Promise<DebugResult>;
}

/** Most evaluations one pause takes, so a runaway debugger cannot queue without bound. */
const MAX_REQUESTS = 1024;
const EMPTY_RESULT: DebugValue = Object.freeze({ vt: 0, typeName: 'Empty', value: null });

export class PauseInspector implements DebugInspector {
	private open = true;
	private requests = 0;
	private tail: Promise<unknown> = Promise.resolve();
	private fatal: { error: unknown } | undefined;
	/** True while an evaluation has yet to answer. */
	pending = 0;

	constructor(
		private readonly stack: readonly ActiveFrame[],
		private readonly run: RunContext,
		private readonly quiet: (on: boolean) => void,
	) {}

	variables(frame = 0): readonly DebugMember[] {
		const active = this.frame(frame);
		if (!active) return Object.freeze([]);
		const { code, slots, statics } = active.frame;
		const p = code.bound;
		const out: DebugMember[] = [];
		for (const group of [p.params, p.result ? [p.result] : [], p.locals, p.statics])
			for (const symbol of group) {
				if (out.length >= 256) return Object.freeze(out);
				const cell: Ref | undefined = (group === p.statics ? statics : slots)[symbol.slot];
				out.push(Object.freeze({ name: symbol.name, ...describe(cell) }));
			}
		return Object.freeze(out);
	}

	evaluate(expression: string, frame = 0): Promise<DebugResult> {
		return this.request(expression, frame, 'value');
	}

	assign(statement: string, frame = 0): Promise<DebugResult> {
		return this.request(statement, frame, 'assign');
	}

	/** Waits for the evaluations asked for; throws what ended the run in one (End, a limit). */
	async settle(): Promise<void> {
		this.open = false;
		await this.tail;
		if (this.fatal) throw this.fatal.error;
	}

	close(): void {
		this.open = false;
	}

	private frame(index: number): ActiveFrame | undefined {
		if (!this.open || !Number.isInteger(index) || index < 0) return undefined;
		return this.stack[this.stack.length - 1 - index];
	}

	private request(text: string, frame: number, kind: 'value' | 'assign'): Promise<DebugResult> {
		const active = this.frame(frame);
		const refuse = (message: string) => Promise.resolve({ ok: false as const, message });
		if (!active) return refuse('The program is not paused in that procedure');
		if (typeof text !== 'string') return refuse('Syntax error');
		if (++this.requests > MAX_REQUESTS) return refuse('Too many evaluations in one pause');
		this.pending++;
		const answer = this.tail.then(() => this.answer(active, text, kind));
		this.tail = answer.finally(() => this.pending--);
		return answer;
	}

	private async answer(
		active: ActiveFrame,
		text: string,
		kind: 'value' | 'assign',
	): Promise<DebugResult> {
		if (this.fatal) return { ok: false, message: 'The program has ended' };
		const { run } = this;
		const restore = run.session.err.save();
		this.quiet(true);
		// The run computes again, so a call the host makes from one of its members joins it.
		const { waiting } = run;
		run.waiting = null;
		run.suspended = false;
		try {
			const computed = this.compute(active, text, kind);
			const value =
				computed instanceof Promise ? await run.park(run.guard.wait(computed)) : computed;
			if (typeof value === 'string') return { ok: false, message: value };
			if (kind === 'assign') return { ok: true, result: EMPTY_RESULT };
			return { ok: true, result: { ...describe({ value }), typeName: typeNameOf(value) } };
		} catch (e) {
			if (e instanceof VbaCompileError) return { ok: false, message: e.diagnostic.message };
			if (!isTrappable(e)) {
				this.fatal = { error: e };
				const ended = e instanceof VbaStop || (e instanceof VbaAbort && e.reason === 'end');
				return {
					ok: false,
					message: ended ? 'The program has ended' : String((e as Error).message),
				};
			}
			const error = toVbaError(e);
			if (error instanceof VbaAbort) return { ok: false, message: error.message };
			return { ok: false, number: error.number, message: error.description };
		} finally {
			run.waiting = waiting;
			run.suspended = true;
			this.quiet(false);
			restore();
		}
	}

	/** The value, or the message of a compile error. */
	private compute(
		{ frame, pc }: ActiveFrame,
		text: string,
		kind: 'value' | 'assign',
	): MaybeValue | string {
		const { services } = this.run;
		const p = frame.code.bound;
		const line = frame.code.code[pc]?.line ?? 0;
		const watch = bindWatch(services.program, p, text, kind, line);
		if ('error' in watch) return watch.error;
		try {
			return services.watch(p, watch.statement, kind)(frame);
		} finally {
			watch.release();
		}
	}
}
