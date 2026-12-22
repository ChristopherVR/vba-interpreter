// Optional per-run debugger. It observes executable statement boundaries and returns
// control to the existing executor. Expressions run only when the host asks (debug-watch.ts).
import type { VbaStackFrame } from '../exec/contract';
import { VbaStop } from '../exec/outcome';
import { VbaAbort } from '../runtime/index';
import { location, snapshot, type ActiveFrame, type DebugPause } from './debug-snapshot';
import { PauseInspector, type DebugInspector } from './debug-watch';
import type { Frame } from './frame';
import type { RunContext } from './run-context';

export interface DebugBreakpoint {
	readonly module: string;
	/** 1-based physical source line, not a VBA line number label. */
	readonly line: number;
}

export type DebugCommand = 'continue' | 'stepInto' | 'stepOver' | 'stepOut' | 'stop';

export interface DebugRunSettings {
	readonly breakOnEntry?: boolean;
	/** Up to 1,024 module and source line pairs. */
	readonly breakpoints?: readonly DebugBreakpoint[];
}

export interface InterpreterDebugger extends DebugRunSettings {
	/** Called while the run is parked. The run's deadline and cancellation still apply. */
	readonly onPause: (
		pause: DebugPause,
		/** Variables, watches and edits of the paused run. Absent for a synchronous-only pause. */
		inspector?: DebugInspector,
	) => DebugCommand | Promise<DebugCommand>;
	/** Sampled once at the start of a top-level run or event. Return overrides
	 * for the static settings, or undefined to run without debugging. */
	readonly settings?: () => DebugRunSettings | undefined;
	/** A cheap synchronous interrupt check at each executable statement. */
	readonly shouldPause?: () => boolean;
	/** Async hosts can pause in the caller after synchronous-only work completes. */
	readonly deferSynchronous?: boolean;
}

const failure = () =>
	new VbaAbort('internal', 'Invalid debugger response or debugger callback failed');

type Points = ReadonlyMap<string, ReadonlySet<number>>;
function index(points: readonly DebugBreakpoint[]): Points {
	const lines = new Map<string, Set<number>>();
	if (!Array.isArray(points) || points.length > 1024)
		throw new RangeError('Invalid debugger breakpoint list');
	for (const point of points) {
		if (
			!Number.isSafeInteger(point.line) ||
			point.line < 1 ||
			typeof point.module !== 'string' ||
			point.module.length > 128
		)
			throw new RangeError('Invalid debugger breakpoint');
		const key = point.module.toLowerCase();
		const set = lines.get(key) ?? new Set<number>();
		set.add(point.line);
		lines.set(key, set);
	}
	return lines;
}

export class DebugSettings {
	private readonly lines: Points;
	constructor(private readonly host: InterpreterDebugger) {
		this.lines = index(host.breakpoints ?? []);
	}

	start(run: RunContext): RunDebugger | undefined {
		// A host call while selecting settings must queue like a call made while paused.
		run.suspended = true;
		try {
			const settings = this.host.settings ? this.host.settings() : {};
			if (settings === undefined) return;
			if (settings instanceof Promise) {
				settings.catch(() => undefined);
				throw failure();
			}
			if (
				!settings ||
				typeof settings !== 'object' ||
				Array.isArray(settings) ||
				(settings.breakOnEntry !== undefined && typeof settings.breakOnEntry !== 'boolean')
			)
				throw failure();
			const lines = settings.breakpoints === undefined ? this.lines : index(settings.breakpoints);
			return new RunDebugger(
				this.host,
				run,
				lines,
				settings.breakOnEntry ?? this.host.breakOnEntry ?? false,
			);
		} catch {
			throw failure();
		} finally {
			run.suspended = false;
		}
	}
}

export class RunDebugger {
	private readonly stack: ActiveFrame[] = [];

	private quiet = false;
	private stepDepth = -1;
	private syncDepth = 0;
	private deferred: { reason: DebugPause['reason']; from: VbaStackFrame } | undefined;
	private asserted = false;
	private disposed = false;
	private interrupt: ((cause: unknown) => void) | undefined;

	constructor(
		private readonly host: InterpreterDebugger,
		private readonly run: RunContext,
		private readonly lines: Points,
		private entry: boolean,
	) {}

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
		if (!active || this.quiet) return;
		const { frame, pc: previous } = active;
		const instr = frame.code.code[pc];
		if (!instr?.sequence) return;
		active.pc = pc;
		if (this.deferred) return this.after();
		const entry = this.entry;
		this.entry = false;
		if (instr.sequence === 'stop') return this.pause('stop', active);
		if (entry) return this.pause('entry', active);
		if (this.host.shouldPause && this.notify(() => this.host.shouldPause?.()))
			return this.pause('pause', active);
		// A physical breakpoint fires once for a run of colon-separated statements,
		// and again on a backwards branch, even if it returns to that same line.
		if (
			this.lines.size &&
			(previous >= pc || frame.code.code[previous]?.line !== instr.line) &&
			this.lines.get(frame.code.bound.module.name.toLowerCase())?.has(instr.line)
		)
			return this.pause('breakpoint', active);
		if (frame.depth <= this.stepDepth) return this.pause('step', active);
	}

	assertion(): void {
		if (!this.quiet) this.asserted = true;
	}

	/** Assertions report to the ordinary sink before we pause. */
	after(): void | Promise<void> {
		const active = this.stack.at(-1);
		if (!active || this.quiet) return;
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
		if (this.syncDepth && this.host.deferSynchronous) {
			this.deferred = { reason, from: location(active) };
			return;
		}
		this.check();
		const data = snapshot(this.stack, reason, this.syncDepth > 0, from);
		const inspector = this.syncDepth
			? undefined
			: new PauseInspector([...this.stack], this.run, (on) => (this.quiet = on));
		let command = this.notify(() => this.host.onPause(data, inspector));
		// Evaluations the host asked for and did not wait for still come before its command.
		if (inspector?.pending) command = Promise.resolve(command);
		if (!(command instanceof Promise)) {
			inspector?.close();
			return this.resume(command, active.frame.depth);
		}
		const pending = command.catch(() => {
			throw failure();
		});
		if (this.syncDepth) {
			pending.catch(() => undefined);
			throw new VbaAbort('internal', 'Synchronous debugger response required');
		}
		return this.wait(pending, active.frame.depth, inspector);
	}

	private check(): void {
		this.run.guard.poll();
		if (this.disposed) throw new VbaAbort('cancel', 'The program was disposed');
	}

	private async wait(
		answer: Promise<DebugCommand>,
		depth: number,
		inspector: PauseInspector | undefined,
	): Promise<void> {
		const pending = answer.then(async (command) => {
			await inspector?.settle();
			return command;
		});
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
			inspector?.close();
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
