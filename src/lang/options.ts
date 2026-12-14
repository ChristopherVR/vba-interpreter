import type { ConditionalValue, ModuleKind } from './ast/module';
import { type VbaLangLimits, resolveLimits } from './limits';

/** How a date literal of three numbers is read: month/day/year, year/month/day or day/month/year. */
export type DateFieldOrder = 'mdy' | 'ymd' | 'dmy';

/** How date literals (`#1/2/03#`) are read. Every field is explicit: the lexer reads no clock. */
export interface DateLiteralOptions {
	/** The year a literal without one (`#1/2#`, `#Jan 2#`) falls in. */
	readonly currentYear: number;
	/** The last year a one- or two-digit year can mean: 2049 reads `49` as 2049 and `50` as 1950. */
	readonly twoDigitYearMax: number;
	/** The readings tried in turn for three numbers; the first that names a real date wins. */
	readonly dateOrder: readonly DateFieldOrder[];
}

/** The two-digit year window the VBA editor used on the reference machine (1950 to 2049). */
export const DEFAULT_TWO_DIGIT_YEAR_MAX = 2049;

/**
 * The date reading order observed in the VBA editor on a machine whose short date is
 * `yyyy-MM-dd`: month/day/year, then year/month/day, then day/month/year. Other locales may try
 * their own order second; pass it explicitly for them.
 */
export const DEFAULT_DATE_ORDER: readonly DateFieldOrder[] = Object.freeze(['mdy', 'ymd', 'dmy']);

/** Options every entry point that reads tokens takes. */
export interface LexicalOptions {
	/**
	 * Overrides of {@link DEFAULT_VBA_LANG_LIMITS}. Values that are not positive integers are
	 * ignored.
	 */
	readonly limits?: Partial<VbaLangLimits>;
	/** See {@link DateLiteralOptions.currentYear}; defaults to the system clock's year at the call. */
	readonly currentYear?: number;
	/** See {@link DateLiteralOptions.twoDigitYearMax}; defaults to {@link DEFAULT_TWO_DIGIT_YEAR_MAX}. */
	readonly twoDigitYearMax?: number;
	/** See {@link DateLiteralOptions.dateOrder}; defaults to {@link DEFAULT_DATE_ORDER}. */
	readonly dateOrder?: readonly DateFieldOrder[];
}

/** Options of `parseModule` and the other entry points that parse. */
export interface ParseOptions extends LexicalOptions {
	/**
	 * Conditional compilation constants, merged over {@link DEFAULT_CONDITIONAL_CONSTANTS}
	 * (names are case-insensitive; `true` is -1).
	 */
	readonly constants?: Readonly<Record<string, ConditionalValue | boolean>>;
	/** The module kind when the caller knows it (from the project's `dir` stream); else inferred. */
	readonly moduleKind?: ModuleKind;
	/** Accept Option VBASupport 0 and Option Compatible headers and disallow conditional compilation. */
	readonly basic?: boolean;
}

/** Lexical options with every default applied. */
export interface ResolvedLexicalOptions {
	readonly limits: VbaLangLimits;
	readonly dates: DateLiteralOptions;
}

const ORDERS: ReadonlySet<string> = new Set(['mdy', 'ymd', 'dmy']);

/**
 * Applies the defaults. This is the one place the front end reads the clock, and only when the
 * caller gives no `currentYear`.
 */
export function resolveLexicalOptions(options: LexicalOptions = {}): ResolvedLexicalOptions {
	const year = (value: number | undefined): value is number =>
		typeof value === 'number' && Number.isInteger(value) && value >= 100 && value <= 9999;
	const order = (options.dateOrder ?? []).filter((item) => ORDERS.has(item));
	return {
		limits: resolveLimits(options.limits),
		dates: {
			currentYear: year(options.currentYear) ? options.currentYear : new Date().getFullYear(),
			twoDigitYearMax:
				year(options.twoDigitYearMax) && options.twoDigitYearMax >= 199
					? options.twoDigitYearMax
					: DEFAULT_TWO_DIGIT_YEAR_MAX,
			dateOrder: order.length > 0 ? order : DEFAULT_DATE_ORDER,
		},
	};
}
