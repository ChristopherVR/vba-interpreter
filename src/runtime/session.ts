// The state one running VBA program shares: its environment (regional settings, limits, clock,
// time zone, caches), the Err object, the Rnd generator, the host UI, the Debug sink and the
// environment variables. Executors create one session per run.
//
// Library calling convention (both executors rely on it):
// - arguments and results are `Value`s; an omitted optional argument is `undefined` or `MISSING`;
// - every value operation that reads regional settings, limits or the clock takes `env: VbaEnv`
//   as its LAST, optional parameter (a session is an environment);
// - a function that reads or changes session state (Rnd, Now, MsgBox, Environ) takes the session
//   as its FIRST parameter.
import { DEFAULT_ENV, machineUtcOffset, type VbaEnv, type WorkMeter } from './env';
import { ErrObject } from './err-object';
import type { MaybePromise } from './host';
import { LikePatternCache } from './like-cache';
import { DEFAULT_LIMITS, type VbaLimits } from './limits';
import { EN_US, type VbaLocale } from './locale';

/** The dialogs `MsgBox` and `InputBox` delegate to. Either may answer asynchronously. */
export interface VbaUi {
	/** Returns the `VbMsgBoxResult` of the button pressed (1 OK, 2 Cancel, 6 Yes, 7 No, ...). */
	msgBox(prompt: string, buttons: number, title: string): MaybePromise<number>;
	/** Returns the text entered, or `null` for Cancel (InputBox then returns ""). */
	inputBox(prompt: string, title: string, defaultText: string): MaybePromise<string | null>;
}

/** Where `Debug.Print` writes; `Debug.Assert False` calls `assertFailed`. */
export interface DebugSink {
	print(text: string): void;
	assertFailed?(): void;
}

/** The state of VBA's Rnd generator: a 24-bit seed. */
export interface RndState {
	seed: number;
	/** The last value Rnd returned (`Rnd(0)` repeats it). */
	last: number;
}

/** VBA's documented initial seed: an unseeded program gets the same sequence every run. */
export const RND_INITIAL_SEED = 0x50000;

export interface VbaSession extends VbaEnv {
	readonly err: ErrObject;
	readonly rnd: RndState;
	readonly ui: VbaUi | undefined;
	readonly debug: DebugSink;
	/**
	 * `Environ(name)`; undefined reads as "". The default host exposes no variables. Anything but a
	 * string is ignored, so a host may back it with a plain object.
	 */
	readonly environ: (name: string) => string | undefined;
	/** The project name, the default `Err.Source`. */
	readonly projectName: string;
}

export interface SessionOptions {
	readonly locale?: VbaLocale;
	readonly limits?: VbaLimits;
	readonly ui?: VbaUi;
	readonly debug?: DebugSink;
	readonly environ?: (name: string) => string | undefined;
	readonly clock?: () => Date;
	/** Minutes east of UTC at an instant (default: the machine's time zone). */
	readonly utcOffset?: (instant: Date) => number;
	readonly projectName?: string;
	/** Receives the work of big operations (an executor's time limit). */
	readonly meter?: WorkMeter;
}

export function createSession(options: SessionOptions = {}): VbaSession {
	const projectName = options.projectName ?? 'VBAProject';
	return {
		locale: options.locale ?? EN_US,
		limits: options.limits ?? DEFAULT_LIMITS,
		clock: options.clock ?? DEFAULT_ENV.clock,
		utcOffset: options.utcOffset ?? machineUtcOffset,
		likeCache: new LikePatternCache(),
		meter: options.meter,
		err: new ErrObject(projectName),
		rnd: { seed: RND_INITIAL_SEED, last: RND_INITIAL_SEED / 0x1000000 },
		ui: options.ui,
		debug: options.debug ?? { print: () => undefined },
		environ: options.environ ?? (() => undefined),
		projectName,
	};
}
