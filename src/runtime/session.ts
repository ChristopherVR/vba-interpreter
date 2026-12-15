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
import { FileTable } from './files/table';
import { EN_US, type VbaLocale } from './locale';
import { SANDBOX_PLATFORM, type VbaObjectFactory, type VbaPlatform } from './platform';

/** The dialogs `MsgBox` and `InputBox` delegate to. Either may answer asynchronously. */
export interface VbaUi {
	/** Returns the `VbMsgBoxResult` of the button pressed (1 OK, 2 Cancel, 6 Yes, 7 No, ...). */
	msgBox(prompt: string, buttons: number, title: string): MaybePromise<number>;
	/** Returns the text entered, or `null` for Cancel (InputBox then returns ""). */
	inputBox(prompt: string, title: string, defaultText: string): MaybePromise<string | null>;
}

/** Where `Debug.Print` writes; `Debug.Assert False` calls `assertFailed`. */
export interface DebugSink {
	/** Receives the text of one `Debug.Print` line. */
	print(text: string): void;
	/** Called when `Debug.Assert` fails; optional. */
	assertFailed?(): void;
}

/** The state of VBA's Rnd generator: a 24-bit seed. */
export interface RndState {
	/** The current 24-bit seed. */
	seed: number;
	/** The last value Rnd returned (`Rnd(0)` repeats it). */
	last: number;
}

/** VBA's documented initial seed: an unseeded program gets the same sequence every run. */
export const RND_INITIAL_SEED = 0x50000;

/**
 * The state one running VBA program shares: its environment (a session is a {@link VbaEnv}), the
 * Err object, the Rnd generator, the host UI, the Debug sink and the environment variables.
 * Executors create one per run with {@link createSession}. Functions that read or change session
 * state take the session as their first argument.
 */
export interface VbaSession extends VbaEnv {
	/** The program's `Err` object. */
	readonly err: ErrObject;
	/** The state of the Rnd generator. */
	readonly rnd: RndState;
	/** The host's MsgBox and InputBox dialogs; undefined when the host has none. */
	readonly ui: VbaUi | undefined;
	/** Where `Debug.Print` writes. */
	readonly debug: DebugSink;
	/**
	 * `Environ(name)`; undefined reads as "". The default host exposes no variables. Anything but a
	 * string is ignored, so a host may back it with a plain object.
	 */
	readonly environ: (name: string) => string | undefined;
	/** The project name, the default `Err.Source`. */
	readonly projectName: string;
	/** The capabilities the program runs with (files, environment, objects); the sandbox by default. */
	readonly platform: VbaPlatform;
	/** `CreateObject`'s classes from the platform, by lower-case ProgID. */
	readonly objectFactories: ReadonlyMap<string, VbaObjectFactory>;
	/** The open files, the current folder and the `Dir` listing. */
	readonly files: FileTable;
}

/** Settings for {@link createSession}; each one omitted takes the default. */
export interface SessionOptions {
	/** Regional settings (default {@link EN_US}). */
	readonly locale?: VbaLocale;
	/** Limits (default {@link DEFAULT_LIMITS}). */
	readonly limits?: VbaLimits;
	/** The MsgBox and InputBox dialogs (default none). */
	readonly ui?: VbaUi;
	/** Where `Debug.Print` writes (default nowhere). */
	readonly debug?: DebugSink;
	/** Looks up `Environ` variables (default none are defined). */
	readonly environ?: (name: string) => string | undefined;
	/** The current instant (default the machine's clock). */
	readonly clock?: () => Date;
	/** Minutes east of UTC at an instant (default: the machine's time zone). */
	readonly utcOffset?: (instant: Date) => number;
	/** The project name, the default `Err.Source` (default `"VBAProject"`). */
	readonly projectName?: string;
	/** Receives the work of big operations (an executor's time limit). */
	readonly meter?: WorkMeter;
	/**
	 * The capabilities the program runs with (default the sandbox: none). `environ` and `clock`
	 * given here take precedence over the platform's.
	 */
	readonly platform?: VbaPlatform;
}

/**
 * A new session for one run: a fresh Err object, the Rnd generator at VBA's initial seed and its
 * own Like pattern cache.
 */
export function createSession(options: SessionOptions = {}): VbaSession {
	const projectName = options.projectName ?? 'VBAProject';
	const platform = options.platform ?? SANDBOX_PLATFORM;
	const objectFactories = new Map<string, VbaObjectFactory>();
	for (const [id, make] of Object.entries(platform.objects ?? {}))
		objectFactories.set(id.toLowerCase(), make);
	return {
		locale: options.locale ?? EN_US,
		limits: options.limits ?? DEFAULT_LIMITS,
		clock: options.clock ?? platform.clock ?? DEFAULT_ENV.clock,
		utcOffset: options.utcOffset ?? machineUtcOffset,
		likeCache: new LikePatternCache(),
		meter: options.meter,
		err: new ErrObject(projectName),
		rnd: { seed: RND_INITIAL_SEED, last: RND_INITIAL_SEED / 0x1000000 },
		ui: options.ui,
		debug: options.debug ?? { print: () => undefined },
		environ: options.environ ?? platform.environ ?? (() => undefined),
		projectName,
		platform,
		objectFactories,
		files: new FileTable(
			platform.files,
			() => options.meter?.poll?.(),
			options.locale?.ansiCodePage,
		),
	};
}
