// Optional per-run debugger. It observes executable statement boundaries and returns
// control to the existing executor. It never evaluates expressions or executes a frame.
import type { VbaStackFrame } from '../exec/contract';
import { VbaStop } from '../exec/outcome';
import { VbaAbort } from '../runtime/index';
import { location, snapshot, type ActiveFrame, type DebugPause } from './debug-snapshot';
import type { Frame } from './frame';
import type { RunContext } from './run-context';

export interface DebugBreakpoint {
	readonly module: string;
	/** 1-based physical source line, not a VBA line number label. */
	readonly line: number;
}

export type DebugCommand = 'continue' | 'stepInto' | 'stepOver' | 'stepOut' | 'stop';

export interface InterpreterDebugger {
	/** Called while the run is parked. The run's deadline and cancellation still apply. */
	readonly onPause: (pause: DebugPause) => DebugCommand | Promise<DebugCommand>;
	readonly breakOnEntry?: boolean;
	/** Copied when the interpreter is created. */
	readonly breakpoints?: readonly DebugBreakpoint[];
	/** A cheap synchronous interrupt check at each executable statement. */
	readonly shouldPause?: () => boolean;
	/** Async hosts can pause in the caller after synchronous-only work completes. */
	readonly deferSynchronous?: boolean;
}

const failure = () =>
	new VbaAbort('internal', 'Invalid debugger response or debugger callback failed');

export class DebugSettings {
	readonly lines = new Map<string, Set<number>>();
	constructor(readonly host: InterpreterDebugger) {
		const points = host.breakpoints ?? [];
		if (points.length > 1024) throw new RangeError('Too many debugger breakpoints');
		for (const point of points) {
			if (!Number.isSafeInteger(point.line) || point.line < 1 || point.module.length > 128)
				throw new RangeError('Invalid debugger breakpoint');
			const key = point.module.toLowerCase();
			const set = this.lines.get(key) ?? new Set<number>();
			set.add(point.line);
			this.lines.set(key, set);
		}
	}
}

export class RunDebugger {
	private readonly stack: ActiveFrame[] = [];
	private entry: boolean;
	private stepDepth = -1;
	private syncDepth = 0;
	private deferred: { reason: DebugPause['reason']; from: VbaStackFrame } | undefined;
	private asserted = false;
	private disposed = false;
	private interrupt: ((cause: unknown) => void) | undefined;

	constructor(
		private readonly options: DebugSettings,
		private readonly run: RunContext,
	) {
		this.entry = options.host.breakOnEntry === true;
	}

	enter(frame: Frame): void {
		this.stack.push({ frame, pc: -1 });
	}

	leave(): void {
		this.stack.pop();
	}

	/** A synchronous storage read or runtime default member cannot consume a Promise. */
	synchronous<T>(work: () => T): T {
		this.syncDepth++;
		try {
			return work();
		} finally {
			this.syncDepth--;
		}
	}

	dispose(): void {
		this.disposed = true;
		this.interrupt?.(new VbaAbort('cancel', 'The program was disposed'));
	}

	before(pc: number): void | Promise<void> {
		const active = this.stack.at(-1);
		if (!active) return;
		const { frame, pc: previous } = active;
		const instr = frame.code.code[pc];
		if (!instr?.sequence) return;
		active.pc = pc;
		if (this.deferred) return this.after();
		const entry = this.entry;
		this.entry = false;
		if (instr.sequence === 'stop') return this.pause('stop', active);
		if (entry) return this.pause('entry', active);
		if (this.options.host.shouldPause && this.notify(() => this.options.host.shouldPause?.()))
			return this.pause('pause', active);
		// A physical breakpoint fires once for a run of colon-separated statements,
		// and again on a backwards branch, even if it returns to that same line.
		if (
			this.options.lines.size &&
			(previous >= pc || frame.code.code[previous]?.line !== instr.line) &&
			this.options.lines.get(frame.code.bound.module.name.toLowerCase())?.has(instr.line)
		)
			return this.pause('breakpoint', active);
		if (frame.depth <= this.stepDepth) return this.pause('step', active);
	}

	assertion(): void {
		this.asserted = true;
	}

	/** Assertions report to the ordinary sink before we pause. */
	after(): void | Promise<void> {
		const active = this.stack.at(-1);
		if (!active) return;
		if (this.asserted) {
			this.asserted = false;
			if (!this.deferred) return this.pause('assert', active);
		}
		if (this.deferred && !this.syncDepth) {
			const { reason, from } = this.deferred;
			this.deferred = undefined;
			return this.pause(reason, active, from);
		}
	}

	/** Calls from inside a debugger callback must queue behind this run. */
	private notify<T>(callback: () => T): T {
		const suspended = this.run.suspended;
		this.run.suspended = true;
		try {
			return callback();
		} catch {
			throw failure();
		} finally {
			this.run.suspended = suspended;
		}
	}

	private pause(
		reason: DebugPause['reason'],
		active: ActiveFrame,
		from?: VbaStackFrame,
	): void | Promise<void> {
		if (this.syncDepth && this.options.host.deferSynchronous) {
			this.deferred = { reason, from: location(active) };
			return;
		}
		this.check();
		const data = snapshot(this.stack, reason, this.syncDepth > 0, from);
		const command = this.notify(() => this.options.host.onPause(data));
		if (!(command instanceof Promise)) return this.resume(command, active.frame.depth);
		const pending = command.catch(() => {
			throw failure();
		});
		if (this.syncDepth) {
			pending.catch(() => undefined);
			throw new VbaAbort('internal', 'Synchronous debugger response required');
		}
		return this.wait(pending, active.frame.depth);
	}

	private check(): void {
		this.run.guard.poll();
		if (this.disposed) throw new VbaAbort('cancel', 'The program was disposed');
	}

	private async wait(pending: Promise<DebugCommand>, depth: number): Promise<void> {
		// Guard.wait races AbortSignal and the deadline. Also honour a poll-only
		// cancel source and dispose even if the debugger never sends a command.
		const cancel = new Promise<never>((_, reject) => {
			this.interrupt = reject;
		});
		const timer = setInterval(() => {
			try {
				this.check();
			} catch (error) {
				this.interrupt?.(error);
			}
		}, 50);
		try {
			const command = await this.run.park(this.run.guard.wait(Promise.race([pending, cancel])));
			this.resume(command, depth);
		} finally {
			clearInterval(timer);
			this.interrupt = undefined;
		}
	}

	private resume(command: DebugCommand, depth: number): void {
		this.check();
		switch (command) {
			case 'continue':
				this.stepDepth = -1;
				break;
			case 'stepInto':
				this.stepDepth = Infinity;
				break;
			case 'stepOver':
				this.stepDepth = depth;
				break;
			case 'stepOut':
				this.stepDepth = depth - 1;
				break;
			case 'stop':
				throw new VbaStop();
			default:
				throw failure();
		}
	}
}
