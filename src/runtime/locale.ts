// The regional settings VBA's conversions and formats read ([MS-VBAL] 5.5.1.2.4 "host-defined
// regional settings"). The runtime never reads the machine's locale: the host passes one of these.

/** Supported single-byte Windows ANSI code pages. */
export type AnsiCodePage = 1250 | 1251 | 1252;

/** Single-byte and East Asian Windows code pages. */
export type WindowsCodePage = AnsiCodePage | 932 | 936 | 949 | 950;

/**
 * The regional settings VBA's conversions and formats read ([MS-VBAL] 5.5.1.2.4). The runtime
 * never reads the machine's locale: the host passes one in the environment. Build one with
 * {@link makeLocale}; {@link EN_US} is the default.
 */
export interface VbaLocale {
	/** BCP 47 tag identifying the profile. Collation remains locale-independent. */
	readonly tag: string;
	/** Independent of the regional date and number settings. Defaults to Windows-1252. */
	readonly ansiCodePage?: WindowsCodePage;
	/** The calendar dates are read and written in. Gregorian by default; `Calendar` selects it. */
	readonly calendar?: 'gregorian' | 'hijri';
	/** Month names while the Hijri calendar is selected; transliterated English names by default. */
	readonly hijriMonthNames?: readonly string[];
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
	/** System week start for an explicit zero argument (1 Sunday through 7 Saturday). */
	readonly firstDay?: 1 | 2 | 3 | 4 | 5 | 6 | 7;
	/** System week one for an explicit zero argument (1 January 1, 2 four days, 3 full week). */
	readonly firstWeek?: 1 | 2 | 3;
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
	ansiCodePage: 1252,
	decimal: '.',
	thousands: ',',
	list: ',',
	dateOrder: 'mdy',
	dateSep: '/',
	firstDay: 1,
	firstWeek: 1,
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

// Windows NLS profiles captured without user overrides. See locale.test.ts for
// the read-only reference probe and examples. Only the host selects a profile.
const names = (text: string): readonly string[] => Object.freeze(text.split(' '));

/** English (Australia), day first and a 12-hour clock. */
export const EN_AU: VbaLocale = makeLocale({
	tag: 'en-AU',
	dateOrder: 'dmy',
	shortDate: 'd/mm/yyyy',
	longDate: 'dddd, d mmmm yyyy',
	currencyNegative: 1,
	firstDay: 2,
});

/** English (United Kingdom), day first and a 24-hour clock. */
export const EN_GB: VbaLocale = makeLocale({
	tag: 'en-GB',
	dateOrder: 'dmy',
	shortDate: 'dd/mm/yyyy',
	longDate: 'dd mmmm yyyy',
	longTime: 'hh:mm:ss',
	currencySymbol: '£',
	currencyNegative: 1,
	firstDay: 2,
	firstWeek: 2,
});

const european = {
	decimal: ',',
	list: ';',
	dateOrder: 'dmy',
	longTime: 'hh:mm:ss',
	am: '',
	pm: '',
	currencySymbol: '€',
	currencyPositive: 3,
	currencyNegative: 8,
	firstDay: 2,
	firstWeek: 2,
} as const;

/** German (Germany). */
export const DE_DE: VbaLocale = makeLocale({
	...european,
	tag: 'de-DE',
	thousands: '.',
	dateSep: '.',
	shortDate: 'dd.mm.yyyy',
	longDate: 'dddd, d. mmmm yyyy',
	monthNames: names(
		'Januar Februar März April Mai Juni Juli August September Oktober November Dezember',
	),
	monthAbbr: names('Jan Feb Mrz Apr Mai Jun Jul Aug Sep Okt Nov Dez'),
	dayNames: names('Sonntag Montag Dienstag Mittwoch Donnerstag Freitag Samstag'),
	dayAbbr: names('So Mo Di Mi Do Fr Sa'),
	trueName: 'Wahr',
	falseName: 'Falsch',
});

/** French (France), using a narrow non-breaking space for digit grouping. */
export const FR_FR: VbaLocale = makeLocale({
	...european,
	tag: 'fr-FR',
	thousands: '\u202f',
	shortDate: 'dd/mm/yyyy',
	longDate: 'dddd d mmmm yyyy',
	monthNames: names(
		'janvier février mars avril mai juin juillet août septembre octobre novembre décembre',
	),
	monthAbbr: names('janv. févr. mars avr. mai juin juil. août sept. oct. nov. déc.'),
	dayNames: names('dimanche lundi mardi mercredi jeudi vendredi samedi'),
	dayAbbr: names('dim. lun. mar. mer. jeu. ven. sam.'),
	trueName: 'Vrai',
	falseName: 'Faux',
});

/** Japanese (Japan), using Gregorian dates and the Windows-932 code page. */
export const JA_JP: VbaLocale = makeLocale({
	tag: 'ja-JP',
	ansiCodePage: 932,
	dateOrder: 'ymd',
	shortDate: 'yyyy/mm/dd',
	longDate: 'yyyy年m月d日',
	longTime: 'h:mm:ss',
	am: '午前',
	pm: '午後',
	currencySymbol: '¥',
	currencyNegative: 1,
	currencyDigits: 0,
	monthNames: names('1月 2月 3月 4月 5月 6月 7月 8月 9月 10月 11月 12月'),
	monthAbbr: names('1 2 3 4 5 6 7 8 9 10 11 12'),
	dayNames: names('日曜日 月曜日 火曜日 水曜日 木曜日 金曜日 土曜日'),
	dayAbbr: names('日 月 火 水 木 金 土'),
});

// The three profiles below were not probed on a Windows installation as the ones above were.
// east-asian-locales.test.ts checks them against published dumps of .NET's culture data and against
// CLDR, and names the settings neither of those covers.

/** Chinese (Simplified, China), using the Windows-936 code page. */
export const ZH_CN: VbaLocale = makeLocale({
	tag: 'zh-CN',
	ansiCodePage: 936,
	dateOrder: 'ymd',
	shortDate: 'yyyy/m/d',
	longDate: 'yyyy年m月d日',
	longTime: 'h:mm:ss',
	am: '上午',
	pm: '下午',
	currencySymbol: '¥',
	currencyNegative: 2,
	firstDay: 2,
	monthNames: names('一月 二月 三月 四月 五月 六月 七月 八月 九月 十月 十一月 十二月'),
	monthAbbr: names('1月 2月 3月 4月 5月 6月 7月 8月 9月 10月 11月 12月'),
	dayNames: names('星期日 星期一 星期二 星期三 星期四 星期五 星期六'),
	dayAbbr: names('周日 周一 周二 周三 周四 周五 周六'),
});

/** Chinese (Traditional, Taiwan), using Gregorian dates and the Windows-950 code page. */
export const ZH_TW: VbaLocale = makeLocale({
	tag: 'zh-TW',
	ansiCodePage: 950,
	dateOrder: 'ymd',
	shortDate: 'yyyy/m/d',
	longDate: 'yyyy年m月d日',
	longTime: 'AM/PM hh:mm:ss',
	am: '上午',
	pm: '下午',
	currencySymbol: 'NT$',
	currencyNegative: 1,
	monthNames: ZH_CN.monthNames,
	monthAbbr: ZH_CN.monthNames,
	dayNames: ZH_CN.dayNames,
	dayAbbr: names('週日 週一 週二 週三 週四 週五 週六'),
});

/** Korean (Korea), using the Windows-949 code page. */
export const KO_KR: VbaLocale = makeLocale({
	tag: 'ko-KR',
	ansiCodePage: 949,
	dateOrder: 'ymd',
	dateSep: '-',
	shortDate: 'yyyy-mm-dd',
	longDate: 'yyyy년 m월 d일 dddd',
	longTime: 'AM/PM h:mm:ss',
	am: '오전',
	pm: '오후',
	currencySymbol: '₩',
	currencyNegative: 1,
	currencyDigits: 0,
	monthNames: names('1월 2월 3월 4월 5월 6월 7월 8월 9월 10월 11월 12월'),
	monthAbbr: names('1 2 3 4 5 6 7 8 9 10 11 12'),
	dayNames: names('일요일 월요일 화요일 수요일 목요일 금요일 토요일'),
	dayAbbr: names('일 월 화 수 목 금 토'),
});
