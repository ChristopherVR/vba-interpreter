// The environment every value operation reads: regional settings, allocation limits, the clock and
// time zone, and the caches a session owns. Nothing here is a hidden global: an executor builds one
// environment per run (a `VbaSession` is one) and passes it to every operation, last.
//
// `DEFAULT_ENV` exists so a host can call an operation without a session; it reads the machine's
// clock and time zone and caches nothing.
import { dateParts, serialDay } from './date-serial';
import { DEFAULT_LIMITS, type VbaLimits } from './limits';
import type { LikePatternCache } from './like-cache';
import { EN_US, type VbaLocale } from './locale';

/**
 * The environment every value operation reads: regional settings, allocation limits, the clock
 * and time zone, and the caches a session owns. An executor builds one per run (a `VbaSession` is
 * one) and passes it to every operation as the last argument. Build one with {@link makeEnv}.
 */
export interface VbaEnv {
	/** The regional settings conversions and formats use. */
	readonly locale: VbaLocale;
	/** The allocation and work limits. */
	readonly limits: VbaLimits;
	/** The current instant: Now, Date, Time, Timer, Randomize and the year a date string omits. */
	readonly clock: () => Date;
	/** Minutes east of UTC at an instant: the host's time zone, which local times are read in. */
	readonly utcOffset: (instant: Date) => number;
	/** Compiled Like patterns, owned by the session; without one nothing is cached. */
	readonly likeCache?: LikePatternCache | undefined;
	/** Receives the work big operations do (`chargeWork`); executors use it for their time limit. */
	readonly meter?: WorkMeter | undefined;
}

/** Settings for {@link makeEnv}; each one omitted takes the default. */
export interface EnvOptions {
	/** Regional settings (default {@link EN_US}). */
	readonly locale?: VbaLocale;
	/** Limits (default {@link DEFAULT_LIMITS}). */
	readonly limits?: VbaLimits;
	/** The current instant (default the machine's clock). */
	readonly clock?: () => Date;
	/** Minutes east of UTC at an instant (default the machine's time zone). */
	readonly utcOffset?: (instant: Date) => number;
	/** A cache for compiled Like patterns (default none). */
	readonly likeCache?: LikePatternCache;
	readonly meter?: WorkMeter;
}

/** The machine's time zone (the default only; hosts that know better pass `utcOffset`). */
export const machineUtcOffset = (instant: Date): number => -instant.getTimezoneOffset();

/** A fixed time zone, `minutes` east of UTC (0 is UTC). */
export const fixedUtcOffset =
	(minutes: number): ((instant: Date) => number) =>
	() =>
		minutes;

/**
 * Where operations report work proportional to their size (characters or elements processed), so
 * an executor can check its time budget after one big operation instead of only every N
 * statements. Small operations report nothing.
 */
export interface WorkMeter {
	charge(work: number): void;
	/**
	 * Called every few thousand steps of one long operation (a RegExp search): throws the run's
	 * `VbaAbort` when it is out of time or cancelled, so the operation stops where it is.
	 */
	poll?(): void;
}

/** Operations smaller than this report no work (the per-statement count covers them). */
export const WORK_REPORT_MIN = 1024;

/** Reports `work` units of an operation to the environment's meter, when it is big enough. */
export function chargeWork(env: VbaEnv, work: number): void {
	if (work >= WORK_REPORT_MIN && env.meter) env.meter.charge(work);
}

/** Asks the environment's meter whether a long operation may go on (see `WorkMeter.poll`). */
export function pollWork(env: VbaEnv): void {
	env.meter?.poll?.();
}

const machineClock = (): Date => new Date();

/** An environment with the given settings; anything omitted takes the default. */
export function makeEnv(options: EnvOptions = {}): VbaEnv {
	return Object.freeze({
		locale: options.locale ?? EN_US,
		limits: options.limits ?? DEFAULT_LIMITS,
		clock: options.clock ?? machineClock,
		utcOffset: options.utcOffset ?? machineUtcOffset,
		likeCache: options.likeCache,
		meter: options.meter,
	});
}

/**
 * The environment used when none is passed: en-US, the default limits, the machine's clock and
 * time zone, and no Like cache.
 */
export const DEFAULT_ENV: VbaEnv = makeEnv();

/** Calendar fields of a local time. */
export interface LocalTime {
	/** The full year, e.g. 2024. */
	readonly year: number;
	/** The month, 1 to 12. */
	readonly month: number;
	/** The day of the month, 1 to 31. */
	readonly day: number;
	/** The hour, 0 to 23. */
	readonly hour: number;
	/** The minute, 0 to 59. */
	readonly minute: number;
	/** The second, 0 to 59. */
	readonly second: number;
	/** The millisecond, 0 to 999. */
	readonly millisecond: number;
}

/** An instant as local calendar fields in a time zone `offset` minutes east of UTC. */
export function localFields(instant: Date, offset: number): LocalTime {
	const t = new Date(instant.getTime() + offset * 60_000);
	return {
		year: t.getUTCFullYear(),
		month: t.getUTCMonth() + 1,
		day: t.getUTCDate(),
		hour: t.getUTCHours(),
		minute: t.getUTCMinutes(),
		second: t.getUTCSeconds(),
		millisecond: t.getUTCMilliseconds(),
	};
}

/** The environment's current local time. */
export function localNow(env: VbaEnv): LocalTime {
	const instant = env.clock();
	return localFields(instant, env.utcOffset(instant));
}

/** The current local year: what a date string without a year means. */
export function currentYear(env: VbaEnv): number {
	const { year, month, day } = localNow(env);
	return env.locale.calendar === 'hijri'
		? dateParts(serialDay(year, month, day), env.locale).year
		: year;
}
