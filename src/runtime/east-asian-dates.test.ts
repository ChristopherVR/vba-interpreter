import { describe, expect, it } from 'vitest';
import {
	JA_JP,
	KO_KR,
	ZH_CN,
	ZH_TW,
	dateValue,
	formatCurrency,
	formatDateTime,
	formatValue,
	makeEnv,
	parseDate,
	partsToSerial,
	toStr,
	vDate,
	vDbl,
	vInt,
	vStr,
} from './index';

const day = partsToSerial(2024, 3, 4);
const date = vDate(day + (15 * 3600 + 4 * 60 + 5) / 86400);

describe('Japanese eras', () => {
	const env = makeEnv({ locale: JA_JP });
	const show = (serial: number, f: string) => formatValue(vDate(serial), f, 1, 1, env);

	it('formats the era and its year', () => {
		expect(show(day, 'ggge年m月d日')).toBe('令和6年3月4日');
		expect(show(day, 'gee.mm.dd')).toBe('R06.03.04');
		expect(show(partsToSerial(2019, 4, 30), 'gg e')).toBe('平 31');
		expect(show(partsToSerial(2019, 5, 1), 'ggg e')).toBe('令和 1');
		expect(show(partsToSerial(1926, 12, 24), 'ge')).toBe('T15');
		expect(show(partsToSerial(1800, 1, 1), 'ggge')).toBe('1800');
		expect(show(day, 'aaa')).toBe('月');
		expect(show(day + 1, 'yyyy/m/d(aaa) aaaa ddd')).toBe('2024/3/5(火) 火曜日 Tue');
		expect(show(day, 'yyyy a oo aa/p')).toBe('2024 a oo aa');
		// Elsewhere the letters are text.
		expect(formatValue(vDate(day), 'yyyy aaa', 1, 1)).toBe('2024 aaa');
		expect(formatValue(vDate(day), 'g yyyy', 1, 1)).toBe('g 2024');
		expect(formatValue(vDbl(1234), '0.0E+00', 1, 1, env)).toBe('1.2E+03');
	});

	it('reads era dates', () => {
		for (const text of ['令和6年3月4日', 'R6.3.4', 'r6/3/4', '令6.3.4', 'R06-03-04'])
			expect([text, parseDate(text, JA_JP)]).toEqual([text, day]);
		expect(parseDate('平成元年5月1日', JA_JP)).toBe(partsToSerial(1989, 5, 1));
		expect(parseDate('令和6年3月4日 午後3:04:05', JA_JP)).toBeCloseTo(date.v, 9);
		for (const text of ['令和0年1月1日', '平成40年1月1日', '令和6年13月1日', 'X6.3.4', '令和6年'])
			expect([text, parseDate(text, JA_JP)]).toEqual([text, undefined]);
		expect(parseDate('令和6年3月4日')).toBeUndefined();
	});
});

describe('Chinese and Korean profiles', () => {
	const cases = [
		{
			locale: ZH_CN,
			short: '2024/3/4 15:04:05',
			long: '2024年3月4日',
			names: '周一 星期一 三月',
			money: '¥-1,234.50',
		},
		{
			locale: ZH_TW,
			short: '2024/3/4 下午 03:04:05',
			long: '2024年3月4日',
			names: '週一 星期一 三月',
			money: '-NT$1,234.50',
		},
		{
			locale: KO_KR,
			short: '2024-03-04 오후 3:04:05',
			long: '2024년 3월 4일 월요일',
			names: '월 월요일 3월',
			money: '-₩1,235',
		},
	];

	it.each(cases)('$locale.tag formats and reads its dates', (c) => {
		const env = makeEnv({ locale: c.locale });
		expect(toStr(date, env)).toBe(c.short);
		expect(formatValue(date, 'c', 1, 1, env)).toBe(c.short);
		expect(formatDateTime(date, vInt(1), env)).toEqual(vStr(c.long));
		expect(formatValue(date, 'aaa aaaa oooo', 1, 1, env)).toBe(c.names);
		expect(formatValue(date, 'ddd dddd mmm mmmm', 1, 1, env)).toBe('Mon Monday Mar March');
		expect(formatCurrency(vDbl(-1234.5), undefined, undefined, undefined, undefined, env)).toEqual(
			vStr(c.money),
		);
		expect(parseDate(c.short, c.locale)).toBeCloseTo(date.v, 9);
		expect(dateValue(vStr(c.long.replace(' 월요일', '')), env)).toEqual(vDate(day));
	});

	it.each(cases)('$locale.tag has the day names ICU has', ({ locale }) => {
		const intl = (weekday: 'short' | 'long') =>
			Array.from({ length: 7 }, (_, i) =>
				new Intl.DateTimeFormat(locale.tag, { weekday, timeZone: 'UTC' }).format(
					new Date(Date.UTC(2024, 2, 3 + i)),
				),
			);
		expect(locale.dayAbbr).toEqual(intl('short'));
		expect(locale.dayNames).toEqual(intl('long'));
	});
});
