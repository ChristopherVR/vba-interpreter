import { expect, it, vi } from 'vitest';
import {
	JA_JP,
	TRUE,
	FALSE,
	makeEnv,
	makeLimits,
	formatDateTime,
	partsToSerial,
	toStr,
	toDbl,
	dateValue,
	parseDate,
	weekdayName,
	monthName,
	datePart,
	formatCurrency,
	formatNumber,
	asc,
	chr,
	ascW,
	stringS,
	strConv,
	lenB,
	encodeAnsi,
	decodeAnsi,
	encodeRecord,
	vDate,
	vDbl,
	vInt,
	vLng,
	vStr,
} from './index';

const env = makeEnv({ locale: JA_JP });

// Windows NLS, Windows NT 10.0.26300, CultureInfo("ja-JP", false).
// Same read-only regional data fixture procedure as locale.test.ts.
it('uses Japanese Gregorian dates and Sunday as the system first day', () => {
	const day = partsToSerial(2024, 3, 4);
	const date = vDate(day + (15 * 3600 + 4 * 60 + 5) / 86400);
	expect(formatDateTime(date, vInt(1), env)).toEqual(vStr('2024年3月4日'));
	expect(formatDateTime(date, vInt(2), env)).toEqual(vStr('2024/03/04'));
	expect(formatDateTime(date, vInt(3), env)).toEqual(vStr('15:04:05'));
	expect(toStr(date, env)).toBe('2024/03/04 15:04:05');
	expect(parseDate('2024年3月4日 午後3:04:05', JA_JP)).toBeCloseTo(date.v, 9);
	expect(parseDate('2024年2月30日', JA_JP)).toBeUndefined();
	expect(dateValue(vStr('2024年3月4日'), env)).toEqual(vDate(day));
	expect(weekdayName(vInt(2), FALSE, vInt(0), env)).toEqual(vStr('月曜日'));
	expect(weekdayName(vInt(2), TRUE, vInt(0), env)).toEqual(vStr('月'));
	expect(monthName(vInt(3), TRUE, env)).toEqual(vStr('3'));
	expect(monthName(vInt(3), FALSE, env)).toEqual(vStr('3月'));
	expect(datePart(vStr('ww'), vDate(partsToSerial(2021, 1, 1)), vInt(0), vInt(0), env)).toEqual(
		vInt(1),
	);
});

it('uses whole yen and decimal numbers independently', () => {
	const amount = vDbl(-1234.5);
	expect(formatCurrency(amount, undefined, undefined, undefined, undefined, env)).toEqual(
		vStr('-¥1,235'),
	);
	expect(formatNumber(amount, undefined, undefined, undefined, undefined, env)).toEqual(
		vStr('-1,234.50'),
	);
	expect(toDbl(vStr('-¥1,235'), env)).toBe(-1235);
});

it('converts single and double-byte CP932 characters through signed VBA Integers', () => {
	expect(asc(vStr('あい'), env)).toEqual(vInt(-32096));
	expect(asc(vStr('ｶ'), env)).toEqual(vInt(0xb6));
	expect(ascW(vStr('あ'), env)).toEqual(vInt(0x3042));
	expect(chr(vInt(-32096), env)).toEqual(vStr('あ'));
	expect(chr(vLng(0x82a0), env)).toEqual(vStr('あ'));
	expect(chr(vInt(0xb6), env)).toEqual(vStr('ｶ'));
	expect(chr(vInt(0), env)).toEqual(vStr('\0'));
	expect(stringS(vInt(2), vInt(0x1b6), env)).toEqual(vStr('ｶｶ'));
	expect(stringS(vInt(2), vStr('あ'), env)).toEqual(vStr('ああ'));
	for (const code of [-32769, 65536, 0x4142])
		expect(() => chr(vLng(code), env)).toThrow(expect.objectContaining({ number: 5 }));
	expect(() => chr(vInt(-32096))).toThrow(expect.objectContaining({ number: 5 }));
});

it('defaults StrConv to the profile and distinguishes explicit per-call LocaleID', () => {
	expect(strConv(vStr('ｶﾞ'), vInt(4), env)).toEqual(vStr('ガ'));
	expect(strConv(vStr('ガ'), vInt(8), undefined, env)).toEqual(vStr('ｶﾞ'));
	expect(() => strConv(vStr('あ'), vInt(4), vInt(1033), env)).toThrow(
		expect.objectContaining({ number: 5 }),
	);
	expect(strConv(vStr('あ'), vInt(128), vInt(1033), env)).toEqual({ vt: 8, v: '', tailByte: 63 });
	expect(lenB(strConv(vStr('あｶ'), vInt(128), env))).toEqual(vLng(3));
});

it('checks DBCS byte counts for prefixed and fixed fields before writing', () => {
	expect(encodeRecord(vStr('あ'), { variant: false }, false, 932)).toEqual(
		Uint8Array.of(2, 0, 0x82, 0xa0),
	);
	expect(encodeRecord(vStr('あ'), { variant: true }, true, 932)).toEqual(
		Uint8Array.of(8, 0, 2, 0, 0x82, 0xa0),
	);
	expect(() => encodeRecord(vStr('あ'.repeat(32768)), { variant: false }, false, 932)).toThrow(
		expect.objectContaining({ number: 59 }),
	);
	expect(() => encodeRecord(vStr('あX'), { variant: false, fixedLength: 2 }, false, 932)).toThrow(
		expect.objectContaining({ number: 59 }),
	);
	expect(encodeRecord(vStr('あ '), { variant: false, fixedLength: 2 }, false, 932)).toEqual(
		Uint8Array.of(0x82, 0xa0),
	);
});

it('checks decoded limits per character and polls during long file conversions', () => {
	const small = makeEnv({ locale: JA_JP, limits: makeLimits({ maxStringLength: 1 }) });
	expect(decodeAnsi(Uint8Array.of(0x82, 0xa0), 932, small)).toBe('あ');
	expect(() => decodeAnsi(Uint8Array.of(0x82, 0xa0, 0x41), 932, small)).toThrow(
		expect.objectContaining({ number: 14 }),
	);
	expect(() => encodeAnsi('あA', 932, small)).toThrow(expect.objectContaining({ number: 14 }));
	const poll = vi.fn();
	const metered = makeEnv({ locale: JA_JP, meter: { charge: vi.fn(), poll } });
	const text = 'Aあｶﾞ漢字B'.repeat(1000);
	expect(decodeAnsi(encodeAnsi(text, 932, metered), 932, metered)).toBe(text);
	expect(poll.mock.calls.length).toBeGreaterThan(4);
});
