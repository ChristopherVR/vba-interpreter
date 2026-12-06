// The state one running VBA program shares: regional settings, limits, the Err object, the Rnd
// generator, the host UI, the Debug sink, the clock and the environment. Executors create one
// session per run and pass it to the library functions that need it.
//
// Library calling convention (both executors rely on it):
// - arguments and results are `Value`s; an omitted optional argument is `undefined` or `MISSING`;
// - a function that only reads regional settings or limits takes `env: VbaEnv` as its LAST,
//   optional parameter (default en-US and the default limits);
// - a function that reads or changes session state (Rnd, Now, MsgBox, Environ) takes the session
//   as its FIRST parameter.
import { ErrObject } from './err-object';
import type { MaybePromise } from './host';
import { DEFAULT_LIMITS, type VbaLimits } from './limits';
import { EN_US, type VbaLocale } from './locale';
import { MISSING_CODE, type Value } from './value';

/** Regional settings and limits: what most library functions need. */
export interface VbaEnv {
	readonly locale: VbaLocale;
	readonly limits: VbaLimits;
}

export const DEFAULT_ENV: VbaEnv = Object.freeze({ locale: EN_US, limits: DEFAULT_LIMITS });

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
	/** `Environ(name)`; undefined reads as "". The default host exposes no variables. */
	readonly environ: (name: string) => string | undefined;
	/** The current local time (Now, Date, Time, Timer, Randomize). */
	readonly clock: () => Date;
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
	readonly projectName?: string;
}

export function createSession(options: SessionOptions = {}): VbaSession {
	const projectName = options.projectName ?? 'VBAProject';
	return {
		locale: options.locale ?? EN_US,
		limits: options.limits ?? DEFAULT_LIMITS,
		err: new ErrObject(projectName),
		rnd: { seed: RND_INITIAL_SEED, last: RND_INITIAL_SEED / 0x1000000 },
		ui: options.ui,
		debug: options.debug ?? { print: () => undefined },
		environ: options.environ ?? (() => undefined),
		clock: options.clock ?? (() => new Date()),
		projectName,
	};
}

/** True when an optional argument was supplied (not `undefined` and not `Missing`). */
export const given = (v: Value | undefined): v is Value =>
	v !== undefined && !(v.vt === 10 && v.v === MISSING_CODE);
