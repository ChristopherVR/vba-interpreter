// The instruction list of one procedure: statements compile to instructions that return the next
// instruction (or undefined to fall through). Jump targets are filled in once the code after them
// is emitted, so forward jumps (loop exits, labels below) work.
import type { Eval, Instr, Step } from './types';

/** A jump target: its instruction index is known once `mark` is called. */
export class Target {
	pc = -1;
}

export interface LoopFrame {
	readonly kind: 'For' | 'Do';
	readonly exit: Target;
	/** For Each: the block id of its cursor, closed when an Exit leaves the loop. */
	readonly cursor?: number;
}

export class CodeBuilder {
	readonly code: Instr[] = [];
	readonly labels = new Map<string, Target>();
	readonly loops: LoopFrame[] = [];
	/** The end of the procedure (Exit Sub/Function/Property). */
	readonly end = new Target();
	/** The 1-based line of the statement being compiled. */
	line = 0;
	/** The 1-based column where that statement starts. */
	column = 0;
	sequence: Instr['sequence'];
	/** Where Resume Next goes when the statement being compiled fails, if not to the next one. */
	leave: Target | undefined;
	private nextLoop = 0;

	get pc(): number {
		return this.code.length;
	}

	emit(run: Step): number {
		const instr: Instr = { run, line: this.line, column: this.column };
		if (this.sequence) {
			instr.sequence = this.sequence;
			this.sequence = undefined;
		}
		this.code.push(instr);
		return this.code.length - 1;
	}

	/** An instruction that evaluates an expression for its effect. */
	effect(ev: Eval): number {
		return this.emit((f) => {
			const r = ev(f);
			return r instanceof Promise ? r.then(() => undefined) : undefined;
		});
	}

	jump(t: Target): number {
		return this.emit(() => t.pc);
	}

	mark(t: Target): void {
		t.pc = this.code.length;
	}

	label(name: string): Target {
		const key = name.toLowerCase();
		let t = this.labels.get(key);
		if (!t) {
			t = new Target();
			this.labels.set(key, t);
		}
		return t;
	}

	/** A new id for a loop, Select Case or With: its slot in the frame's per-block state. */
	block(): number {
		return this.nextLoop++;
	}

	/**
	 * The innermost open loop of a kind (`Exit For` also leaves a For Each), with the For Each
	 * cursors the exit leaves (that loop's own, and those of loops nested inside it).
	 */
	loop(kind: 'For' | 'Do'): { loop: LoopFrame; cursors: number[] } | undefined {
		const cursors: number[] = [];
		for (let i = this.loops.length - 1; i >= 0; i--) {
			const l = this.loops[i] as LoopFrame;
			if (l.cursor !== undefined) cursors.push(l.cursor);
			if (l.kind === kind) return { loop: l, cursors };
		}
		return undefined;
	}
}
