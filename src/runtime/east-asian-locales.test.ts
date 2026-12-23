// The Japanese, Chinese and Korean profiles against published regional data. Nothing here was read
// from Office.
//
// WINDOWS is what .NET's CultureInfo gives on Windows, as published on npm: `globalize` 0.1.1
// (lib/cultures, whose generator reads "culture info in the Microsoft .Net Framework 4", says its
// README) and `kendo-ui-core` 2026.4.1214 (js/cultures, the same data in .NET's terms; its origin
// is not stated). They agree with each other but for two settings of
// zh-CN, where the older one has "一月" for the abbreviated month and Sunday as the first day; the
// newer one's "1月" and Monday, which CLDR has too, are used. Japanese is there as a control: its
// profile was probed on Windows (locale.test.ts).
//
// CLDR (cldr-json: ca-gregorian.json, numbers.json, weekData.json) is the cross-check, through the
// ICU of the test's engine. It is not Windows data: its Korean short date and its zh-TW clock and
// abbreviated months differ from Windows, and are not compared.
//
// Neither covers the list separator, the medium date, the first week of the year (CLDR has only
// its default of one day) or the leading zero.
import { describe, expect, it } from 'vitest';
import { JA_JP, KO_KR, ZH_CN, ZH_TW } from './index';

const WEEK = {
	chinese: '星期日 星期一 星期二 星期三 星期四 星期五 星期六',
	months: '一月 二月 三月 四月 五月 六月 七月 八月 九月 十月 十一月 十二月',
	numbered: '1 2 3 4 5 6 7 8 9 10 11 12',
};
const suffixed = (mark: string): string =>
	WEEK.numbered
		.split(' ')
		.map((n) => n + mark)
		.join(' ');

/** Patterns as .NET writes them; negative currency patterns: 1 is `-$n`, 2 is `$-n`. */
const WINDOWS = [
	{
		locale: JA_JP,
		d: 'yyyy/MM/dd',
		D: "yyyy'年'M'月'd'日'",
		T: 'H:mm:ss',
		am: '午前',
		pm: '午後',
		symbol: '¥',
		negative: 1,
		decimals: 0,
		firstDay: 0,
		months: suffixed('月'),
		monthsAbbr: WEEK.numbered,
		days: '日曜日 月曜日 火曜日 水曜日 木曜日 金曜日 土曜日',
		daysAbbr: '日 月 火 水 木 金 土',
	},
	{
		locale: ZH_CN,
		d: 'yyyy/M/d',
		D: "yyyy'年'M'月'd'日'",
		T: 'H:mm:ss',
		am: '上午',
		pm: '下午',
		symbol: '¥',
		negative: 2,
		decimals: 2,
		firstDay: 1,
		months: WEEK.months,
		monthsAbbr: suffixed('月'),
		days: WEEK.chinese,
		daysAbbr: '周日 周一 周二 周三 周四 周五 周六',
	},
	{
		locale: ZH_TW,
		d: 'yyyy/M/d',
		D: "yyyy'年'M'月'd'日'",
		T: 'tt hh:mm:ss',
		am: '上午',
		pm: '下午',
		symbol: 'NT$',
		negative: 1,
		decimals: 2,
		firstDay: 0,
		months: WEEK.months,
		monthsAbbr: WEEK.months,
		days: WEEK.chinese,
		daysAbbr: '週日 週一 週二 週三 週四 週五 週六',
	},
	{
		locale: KO_KR,
		d: 'yyyy-MM-dd',
		D: "yyyy'년' M'월' d'일' dddd",
		T: 'tt h:mm:ss',
		am: '오전',
		pm: '오후',
		symbol: '₩',
		negative: 1,
		decimals: 0,
		firstDay: 0,
		months: suffixed('월'),
		monthsAbbr: WEEK.numbered,
		days: '일요일 월요일 화요일 수요일 목요일 금요일 토요일',
		daysAbbr: '일 월 화 수 목 금 토',
	},
];

/** A .NET date pattern in Format codes. */
const vba = (pattern: string): string => pattern.replaceAll("'", '').replaceAll('M', 'm');

/** CLDR's names, from the engine's ICU. */
const names = (tag: string, part: 'weekday' | 'month', style: 'short' | 'long'): string =>
	Array.from({ length: part === 'month' ? 12 : 7 }, (_, i) =>
		new Intl.DateTimeFormat(tag, { [part]: style, timeZone: 'UTC' }).format(
			part === 'month' ? new Date(Date.UTC(2024, i, 1)) : new Date(Date.UTC(2024, 2, 3 + i)),
		),
	).join(' ');

describe.each(WINDOWS)('$locale.tag', (w) => {
	const { locale } = w;
	it('has the settings of the Windows culture data', () => {
		expect([locale.shortDate, locale.longDate]).toEqual([vba(w.d), vba(w.D)]);
		// Format writes the 24-hour clock of .NET's H as h without AM/PM.
		expect(locale.longTime).toBe(w.T.replace('tt', 'AM/PM').replace('H', 'h'));
		expect(locale.dateSep).toBe(locale === KO_KR ? '-' : '/');
		expect([locale.decimal, locale.thousands, locale.timeSep]).toEqual(['.', ',', ':']);
		expect([locale.am, locale.pm]).toEqual([w.am, w.pm]);
		expect([locale.currencySymbol, locale.currencyDigits]).toEqual([w.symbol, w.decimals]);
		expect([locale.currencyPositive, locale.currencyNegative]).toEqual([0, w.negative]);
		expect((locale.firstDay ?? 1) - 1).toBe(w.firstDay);
		expect(locale.digits).toBe(2);
		expect(locale.monthNames.join(' ')).toBe(w.months);
		expect(locale.monthAbbr.join(' ')).toBe(w.monthsAbbr);
		expect(locale.dayNames.join(' ')).toBe(w.days);
		expect(locale.dayAbbr.join(' ')).toBe(w.daysAbbr);
	});

	it('agrees with CLDR where the two should agree', () => {
		expect(names(locale.tag, 'weekday', 'long')).toBe(w.days);
		expect(names(locale.tag, 'weekday', 'short')).toBe(w.daysAbbr);
		// CLDR numbers the months of zh-TW ("3月").
		if (locale !== ZH_TW) expect(names(locale.tag, 'month', 'long')).toBe(w.months);
		const period = (hour: number) =>
			new Intl.DateTimeFormat(locale.tag, { hour: 'numeric', hourCycle: 'h12', timeZone: 'UTC' })
				.formatToParts(new Date(Date.UTC(2024, 2, 4, hour)))
				.find((p) => p.type === 'dayPeriod')?.value;
		// CLDR 46+ switched ko-KR's abbreviated dayPeriod to "AM"/"PM"; Windows keeps "오전"/"오후".
		if (locale !== KO_KR) expect([period(9), period(15)]).toEqual([w.am, w.pm]);
	});
});
