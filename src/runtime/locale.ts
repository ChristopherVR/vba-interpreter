// The regional settings VBA's conversions and formats read ([MS-VBAL] 5.5.1.2.4 "host-defined
// regional settings"). The runtime never reads the machine's locale: the host passes one of these.

/**
 * The regional settings VBA's conversions and formats read ([MS-VBAL] 5.5.1.2.4). The runtime
 * never reads the machine's locale: the host passes one in the environment. Build one with
 * {@link makeLocale}; {@link EN_US} is the default.
 */
export interface VbaLocale {
	/** BCP 47 tag used for text collation (`Option Compare Text`). */
	readonly tag: string;
	/** Decimal symbol, e.g. "." or ",". */
	readonly decimal: string;
	/** Digit grouping symbol, e.g. "," or ".". */
	readonly thousands: string;
	/** List separator, e.g. "," or ";". */
	readonly list: string;
	/** The order of the numeric short date. */
	readonly dateOrder: 'mdy' | 'dmy' | 'ymd';
	/** Date separator, e.g. "/". */
	readonly dateSep: string;
	/** Time separator, e.g. ":". */
	readonly timeSep: string;
	/** Short date in Format codes, e.g. "m/d/yyyy". */
	readonly shortDate: string;
	/** Long date in Format codes, e.g. "dddd, mmmm d, yyyy". */
	readonly longDate: string;
	/** Long time in Format codes, e.g. "h:mm:ss AM/PM" (`ttttt`, General Date). */
	readonly longTime: string;
	/** Medium date in Format codes. */
	readonly mediumDate: string;
	/** Morning designator, e.g. "AM". */
	readonly am: string;
	/** Afternoon designator, e.g. "PM". */
	readonly pm: string;
	/** Currency symbol, e.g. "$". */
	readonly currencySymbol: string;
	/** Currency placement for positive amounts: 0 "$1", 1 "1$", 2 "$ 1", 3 "1 $". */
	readonly currencyPositive: 0 | 1 | 2 | 3;
	/** Negative currency style (Windows LOCALE_INEGCURR); 0 is "($1)". */
	readonly currencyNegative: number;
	/** Digits after the decimal in currency formats. */
	readonly currencyDigits: number;
	/** Digits after the decimal in FormatNumber/Standard. */
	readonly digits: number;
	/** Leading zero before the decimal symbol in fractional numbers. */
	readonly leadingZero: boolean;
	/** Full month names, January first. */
	readonly monthNames: readonly string[];
	/** Abbreviated month names, January first. */
	readonly monthAbbr: readonly string[];
	/** Sunday first. */
	readonly dayNames: readonly string[];
	/** Abbreviated day names, Sunday first. */
	readonly dayAbbr: readonly string[];
	/** The locale's name for `True`, accepted when a String converts to Boolean. */
	readonly trueName: string;
	/** The locale's name for `False`, accepted when a String converts to Boolean. */
	readonly falseName: string;
}

/** United States English regional settings: the default locale. */
export const EN_US: VbaLocale = Object.freeze({
	tag: 'en-US',
	decimal: '.',
	thousands: ',',
	list: ',',
	dateOrder: 'mdy',
	dateSep: '/',
	timeSep: ':',
	shortDate: 'm/d/yyyy',
	longDate: 'dddd, mmmm d, yyyy',
	longTime: 'h:mm:ss AM/PM',
	mediumDate: 'dd-mmm-yy',
	am: 'AM',
	pm: 'PM',
	currencySymbol: '$',
	currencyPositive: 0,
	currencyNegative: 0,
	currencyDigits: 2,
	digits: 2,
	leadingZero: true,
	monthNames: Object.freeze([
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December',
	]),
	monthAbbr: Object.freeze([
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'May',
		'Jun',
		'Jul',
		'Aug',
		'Sep',
		'Oct',
		'Nov',
		'Dec',
	]),
	dayNames: Object.freeze([
		'Sunday',
		'Monday',
		'Tuesday',
		'Wednesday',
		'Thursday',
		'Friday',
		'Saturday',
	]),
	dayAbbr: Object.freeze(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']),
	trueName: 'True',
	falseName: 'False',
});

/** A locale built from en-US with some settings replaced. */
export const makeLocale = (overrides: Partial<VbaLocale>): VbaLocale =>
	Object.freeze({ ...EN_US, ...overrides });
