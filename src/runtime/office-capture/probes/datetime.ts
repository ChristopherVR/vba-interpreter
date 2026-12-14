// VBA.DateTime: date/time parsing (CDate, IsDate, DateValue, TimeValue), DateSerial, TimeSerial,
// DateAdd, DateDiff, DatePart, the part readers and the names.
import { DoubleConstants } from '../../../semantic/index';
import { parseExpression } from '../../../lang/index';
import { sub } from '../../arith';
import { letAs, toDate } from '../../coerce';
import { DATE_MIN, partsToSerial } from '../../date-serial';
import { dateAdd, dateDiff, datePart } from '../../datetime-calc';
import {
	dateSerial,
	dateValue,
	day,
	hour,
	minute,
	month,
	monthName,
	second,
	timeSerial,
	timeValue,
	weekday,
	weekdayName,
	year,
} from '../../datetime';
import { isDate } from '../../information';
import type { VbaEnv } from '../../env';
import { FALSE, NULL, TRUE, VT, vBool, vDate, vDbl, vInt, vStr, type Value } from '../../value';
import { CAPTURE_ENV as L, type Probe } from '../probe';

const env: VbaEnv = L;
const p = (id: string, vba: string, run: () => Value): Probe => ({ id, vba, run });
const s = vStr;
const q = (text: string): string => `"${text.replaceAll('"', '""')}"`;
/** DateSerial(y, m, d) + TimeSerial(h, n, s) evaluated as VBA does: a plain sum of serials. */
const d = (y: number, m: number, dd: number, h = 0, n = 0, sec = 0): Value =>
	vDate(partsToSerial(y, m, dd) + (h * 3600 + n * 60 + sec) / 86_400);
/** The VBA expression for the same date. */
const vd = (y: number, m: number, dd: number, h = 0, n = 0, sec = 0): string =>
	h || n || sec
		? `(DateSerial(${y}, ${m}, ${dd}) + TimeSerial(${h}, ${n}, ${sec}))`
		: `DateSerial(${y}, ${m}, ${dd})`;

// Evaluate constant date arguments from the same text sent to Excel. Computing
// them as JavaScript expressions would round each operation to binary64.
function constantSeconds(id: string, serial: string): Probe {
	return p(id, `Second(CDate(${serial}))`, () => {
		const { expression, diagnostics } = parseExpression(serial);
		const value = new DoubleConstants().fold(expression);
		if (diagnostics.length || value === undefined) throw new Error(`Invalid constant: ${serial}`);
		return second(letAs(VT.Date, vDbl(value), env, true), env);
	});
}

const parsed = [
	'2.5',
	'13.45',
	'1.2.2020',
	'2020.01.05',
	'25.5',
	'2.5.6',
	'1/2/2020',
	'2020-01-05',
	'2020/1/5',
	'1/13/2020',
	'13/1/2020',
	'1-2-20',
	'5 Jan 2020',
	'Jan 5, 2020',
	'January 5 2020',
	'5-Jan-20',
	'Jan 2020',
	'2020 Jan 5',
	'14:30',
	'2:30 PM',
	'2 PM',
	'2PM',
	'14:30:15',
	'12:00 AM',
	'12:00 PM',
	'0:00',
	'24:00',
	'25:00',
	'1:60',
	'2020-01-05 14:30',
	'1/2/2020 3:04:05 PM',
	'Monday, January 6, 2020',
	'31/12/2020',
	'12/31/2020',
	'2/30/2020',
	'1/2/30',
	'1/2/29',
	'1/2/99',
	'1/2/100',
	'100-1-1',
	'9999-12-31',
	'10000-1-1',
	'abc',
	'',
	'  2020-01-05  ',
	'1.5',
	'3:4:5:6',
	'3/2020',
	'2020/3',
	'13/2020',
	'1e5',
	'45000',
	'1,5',
	'Jan',
	'1 2 2020',
	'2020 1 5',
	'12/31/1899',
	'1/1/100',
	'1/2/2020 25:00',
	'2020-02-29',
	'2021-02-29',
	'2020-1-5 2:3',
	'5/6/7',
	'30/30/30',
	'2020-13-01',
	'Feb 30 2020',
	'1:2 am',
	'1:2 a',
	'13:00 PM',
	'0:30 AM',
	'2020-01-05 PM',
	'1/2/2020 14:00 PM',
	'sept 3 2020',
	'Sep 3 2020',
	'mar 2020 4',
	'4 mar',
	'1900-02-29',
	'2020-01-05T10:00',
	'10:20:30.5',
	'1/2/03',
	'0/1/2020',
	'1/0/2020',
];

const yearless = ['1/2', '3/4', 'Dec 25', '25 Dec', '3.4', '12-25'];

export const probes: readonly Probe[] = [
	...parsed.flatMap((text, i) => [
		p(`cdate.${i}`, `CDate(${q(text)})`, () => letAs(VT.Date, s(text), L)),
		p(`isdate.${i}`, `IsDate(${q(text)})`, () => isDate(s(text), env)),
	]),
	...yearless.map((text, i) =>
		p(
			`yearless.${i}`,
			`!Dim x As Date: x = CDate(${q(text)}): v = Month(x) & "/" & Day(x) & "|" & (Year(x) = Year(Date))`,
			() => {
				const x = toDate(s(text), L);
				const r = letAs(VT.Date, vDate(x), L);
				const m = month(r, env) as { v: number };
				const dd = day(r, env) as { v: number };
				const y = year(r, env) as { v: number };
				return s(`${m.v}/${dd.v}|${y.v === new Date().getFullYear() ? 'True' : 'False'}`);
			},
		),
	),
	p('datevalue.str', 'DateValue("2020-01-05 14:30")', () => dateValue(s('2020-01-05 14:30'), env)),
	p('datevalue.date', 'DateValue(CDate(43835.75))', () => dateValue(vDate(43_835.75), env)),
	p('datevalue.num', 'DateValue(43835.75)', () => dateValue(vDbl(43_835.75), env)),
	p('datevalue.time', 'DateValue("14:30")', () => dateValue(s('14:30'), env)),
	p('datevalue.bad', 'DateValue("abc")', () => dateValue(s('abc'), env)),
	p('datevalue.null', 'DateValue(Null)', () => dateValue(NULL, env)),
	p('datevalue.badtime', 'DateValue("2020-01-05 89:98")', () =>
		dateValue(s('2020-01-05 89:98'), env),
	),
	p('timevalue.str', 'TimeValue("2:30 PM")', () => timeValue(s('2:30 PM'), env)),
	p('timevalue.datetime', 'TimeValue("2020-01-05 14:30")', () =>
		timeValue(s('2020-01-05 14:30'), env),
	),
	p('timevalue.date', 'TimeValue("2020-01-05")', () => timeValue(s('2020-01-05'), env)),
	p('timevalue.num', 'TimeValue(0.75)', () => timeValue(vDbl(0.75), env)),
	p('timevalue.neg', 'TimeValue(CDate(-1.25))', () => timeValue(vDate(-1.25), env)),
	// DateSerial
	...(
		[
			[2020, 1, 5],
			[2020, 13, 1],
			[2020, 0, 1],
			[2020, -1, 1],
			[2020, 1, 0],
			[2020, 1, -1],
			[2020, 2, 30],
			[2020, 14, 35],
			[20, 1, 1],
			[29, 1, 1],
			[30, 1, 1],
			[99, 12, 31],
			[0, 1, 1],
			[100, 1, 1],
			[99, 13, 1],
			[9999, 12, 31],
			[9999, 12, 32],
			[10000, 1, 1],
			[-1, 1, 1],
			[1899, 12, 30],
			[1899, 12, 29],
			[2000, 2, 29],
			[1900, 2, 29],
			[2020, 400, 1],
			[2020, 1, 1000],
		] as const
	).map(([y, m, dd]) =>
		p(`dateserial.${y}.${m}.${dd}`, `DateSerial(${y}, ${m}, ${dd})`, () =>
			dateSerial(vInt(y), vInt(m), vInt(dd), env),
		),
	),
	p('dateserial.dbl', 'DateSerial(2020.5, 1.5, 2.5)', () =>
		dateSerial(vDbl(2020.5), vDbl(1.5), vDbl(2.5), env),
	),
	p('dateserial.str', 'DateSerial("2020", "1", "5")', () =>
		dateSerial(s('2020'), s('1'), s('5'), env),
	),
	p('dateserial.overflow', 'DateSerial(2020, 40000, 1)', () =>
		dateSerial(vInt(2020), vDbl(40_000), vInt(1), env),
	),
	p('dateserial.null', 'DateSerial(Null, 1, 1)', () => dateSerial(NULL, vInt(1), vInt(1), env)),
	// TimeSerial
	...(
		[
			[14, 30, 15],
			[25, 0, 0],
			[-1, 0, 0],
			[0, -1, 0],
			[0, 0, -1],
			[0, 90, 0],
			[0, 0, 3600],
			[23, 59, 59],
			[24, 0, 0],
			[-25, 0, 0],
			[12, -30, 0],
			[0, 0, 0],
			[48, 30, 0],
		] as const
	).map(([h, n, sec]) =>
		p(`timeserial.${h}.${n}.${sec}`, `TimeSerial(${h}, ${n}, ${sec})`, () =>
			timeSerial(vInt(h), vInt(n), vInt(sec), env),
		),
	),
	p('timeserial.dbl', 'CDbl(TimeSerial(-1, 0, 0))', () => {
		const r = timeSerial(vInt(-1), vInt(0), vInt(0), env) as { v: number };
		return letAs(VT.Double, vDate(r.v), L);
	}),
	// DateAdd
	...(
		[
			['yyyy', 1, [2020, 2, 29]],
			['yyyy', -1, [2020, 2, 29]],
			['q', 1, [2020, 11, 30]],
			['m', 1, [2020, 1, 31]],
			['m', 1, [2021, 1, 31]],
			['m', -1, [2020, 3, 31]],
			['m', 13, [2020, 1, 31]],
			['y', 1, [2020, 12, 31]],
			['d', 1, [2020, 12, 31]],
			['d', -1, [2020, 1, 1]],
			['w', 1, [2020, 1, 3]],
			['w', 5, [2020, 1, 3]],
			['ww', 2, [2020, 1, 1]],
			['h', 25, [2020, 1, 1, 12]],
			['n', -90, [2020, 1, 1]],
			['s', 86401, [2020, 1, 1]],
			['d', 1.5, [2020, 1, 1]],
			['d', 2.5, [2020, 1, 1]],
			['d', -1.5, [2020, 1, 1]],
			['d', 0.4, [2020, 1, 1]],
			['h', 1.7, [2020, 1, 1]],
			['m', 1.9, [2020, 1, 31]],
			['yyyy', -1920, [2020, 1, 1]],
			['yyyy', 8000, [2020, 1, 1]],
			['d', 1, [9999, 12, 31]],
			['h', 1, [1899, 12, 29, 23]],
			['h', -1, [1899, 12, 30, 0, 30]],
			['n', 30, [1899, 12, 29, 6]],
			['m', 1, [2020, 1, 31, 10, 20, 30]],
			['YYYY', 1, [2020, 1, 1]],
			['D', 1, [2020, 1, 1]],
		] as const
	).map(([unit, n, parts], i) => {
		const [y, m, dd, h = 0, mi = 0, sec = 0] = parts as readonly number[];
		return p(
			`dateadd.${i}`,
			`DateAdd("${unit}", ${n}, ${vd(y ?? 0, m ?? 0, dd ?? 0, h, mi, sec)})`,
			() => dateAdd(s(unit), vDbl(n), d(y ?? 0, m ?? 0, dd ?? 0, h, mi, sec), env),
		);
	}),
	p('dateadd.bad', 'DateAdd("x", 1, DateSerial(2020,1,1))', () =>
		dateAdd(s('x'), vInt(1), d(2020, 1, 1), env),
	),
	p('dateadd.null', 'DateAdd("d", 1, Null)', () => dateAdd(s('d'), vInt(1), NULL, env)),
	p('dateadd.str', 'DateAdd("d", 1, "2020-01-05")', () =>
		dateAdd(s('d'), vInt(1), s('2020-01-05'), env),
	),
	p('dateadd.empty', '!Dim e As Variant: v = DateAdd("d", 1, e)', () =>
		dateAdd(s('d'), vInt(1), { vt: 0 }, env),
	),
	// DateDiff
	...(
		[
			['yyyy', [2020, 12, 31], [2021, 1, 1]],
			['yyyy', [2021, 1, 1], [2020, 12, 31]],
			['q', [2020, 3, 31], [2020, 4, 1]],
			['m', [2020, 1, 31], [2020, 2, 1]],
			['m', [2020, 2, 1], [2020, 1, 31]],
			['y', [2020, 1, 1], [2020, 3, 1]],
			['d', [2020, 1, 1, 23], [2020, 1, 2, 1]],
			['d', [2020, 1, 2, 1], [2020, 1, 1, 23]],
			['w', [2020, 1, 6], [2020, 1, 20]],
			['w', [2020, 1, 6], [2020, 1, 19]],
			['w', [2020, 1, 20], [2020, 1, 6]],
			['w', [2020, 1, 19], [2020, 1, 6]],
			['ww', [2020, 1, 4], [2020, 1, 5]],
			['ww', [2020, 1, 5], [2020, 1, 11]],
			['ww', [2020, 1, 5], [2020, 1, 12]],
			['ww', [2020, 1, 12], [2020, 1, 5]],
			['ww', [2020, 1, 11], [2020, 1, 4]],
			['h', [2020, 1, 1, 10, 59], [2020, 1, 1, 11]],
			['h', [2020, 1, 1, 11], [2020, 1, 1, 10, 59]],
			['n', [2020, 1, 1, 10, 0, 59], [2020, 1, 1, 10, 1]],
			['s', [2020, 1, 1], [2020, 1, 2]],
			['d', [1899, 12, 29, 12], [1899, 12, 30, 12]],
			['h', [1899, 12, 29, 23], [1899, 12, 30, 1]],
			['yyyy', [100, 1, 1], [9999, 12, 31]],
			['s', [100, 1, 1], [9999, 12, 31]],
			['n', [100, 1, 1], [9999, 12, 31]],
			['h', [1899, 12, 28, 23, 30], [1899, 12, 29, 0, 30]],
		] as const
	).map(([unit, a, b], i) => {
		const [y1 = 0, m1 = 0, d1 = 0, h1 = 0, n1 = 0, s1 = 0] = a as readonly number[];
		const [y2 = 0, m2 = 0, d2 = 0, h2 = 0, n2 = 0, s2 = 0] = b as readonly number[];
		return p(
			`datediff.${i}`,
			`DateDiff("${unit}", ${vd(y1, m1, d1, h1, n1, s1)}, ${vd(y2, m2, d2, h2, n2, s2)})`,
			() =>
				dateDiff(
					s(unit),
					d(y1, m1, d1, h1, n1, s1),
					d(y2, m2, d2, h2, n2, s2),
					undefined,
					undefined,
					env,
				),
		);
	}),
	...[1, 2, 3, 4, 5, 6, 7].map((fd) =>
		p(
			`datediff.ww.fd${fd}`,
			`DateDiff("ww", DateSerial(2020,1,1), DateSerial(2020,3,1), ${fd})`,
			() => dateDiff(s('ww'), d(2020, 1, 1), d(2020, 3, 1), vInt(fd), undefined, env),
		),
	),
	...[1, 2, 7].map((fd) =>
		p(
			`datediff.w.fd${fd}`,
			`DateDiff("w", DateSerial(2020,1,1), DateSerial(2020,3,1), ${fd})`,
			() => dateDiff(s('w'), d(2020, 1, 1), d(2020, 3, 1), vInt(fd), undefined, env),
		),
	),
	...(
		[
			[-1.0208333333333335, -0.97916666666666674],
			[-0.0416666666666667, 0.0416666666666667],
			[-0.5, 0.5],
			[-1.75, -1.25],
			[-1.25, -1.75],
			[-2.5, 0.25],
			[-0.25, -0.75],
			[0.25, -0.25],
			[-1.5, 1.5],
			[-10.9, -10.1],
		] as const
	).flatMap(([a, b], i) =>
		(['d', 'h', 'n', 's', 'w', 'yyyy', 'm'] as const).map((unit) =>
			p(`datediff.neg.${i}.${unit}`, `DateDiff("${unit}", CDate(${a}), CDate(${b}))`, () =>
				dateDiff(s(unit), vDate(a), vDate(b), undefined, undefined, env),
			),
		),
	),
	...(['d', 'h', 'n', 's'] as const).map((unit) =>
		p(`datediff.frac.${unit}`, `DateDiff("${unit}", CDate(0.9999), CDate(1.0001))`, () =>
			dateDiff(s(unit), vDate(0.9999), vDate(1.0001), undefined, undefined, env),
		),
	),
	p('datediff.null', 'DateDiff("d", Null, Date)', () =>
		dateDiff(s('d'), NULL, d(2020, 1, 1), undefined, undefined, env),
	),
	p('datediff.bad', 'DateDiff("z", Date, Date)', () =>
		dateDiff(s('z'), d(2020, 1, 1), d(2020, 1, 1), undefined, undefined, env),
	),
	p('datediff.fd.bad', 'DateDiff("d", Date, Date, 8)', () =>
		dateDiff(s('d'), d(2020, 1, 1), d(2020, 1, 1), vInt(8), undefined, env),
	),
	p('datediff.str', 'DateDiff("d", "2020-01-01", "2020-02-01")', () =>
		dateDiff(s('d'), s('2020-01-01'), s('2020-02-01'), undefined, undefined, env),
	),
	// DatePart, Weekday and week numbers around year ends
	...(['yyyy', 'q', 'm', 'y', 'd', 'w', 'ww', 'h', 'n', 's'] as const).map((unit) =>
		p(`datepart.${unit}`, `DatePart("${unit}", ${vd(2020, 8, 15, 13, 14, 15)})`, () =>
			datePart(s(unit), d(2020, 8, 15, 13, 14, 15), undefined, undefined, env),
		),
	),
	...[2019, 2020, 2021, 2024, 2025, 2026, 2027, 2028, 2032, 2033].flatMap((y) =>
		[
			[y, 12, 28],
			[y, 12, 29],
			[y, 12, 30],
			[y, 12, 31],
			[y + 1, 1, 1],
			[y + 1, 1, 2],
			[y + 1, 1, 3],
			[y + 1, 1, 4],
		].flatMap(([yy = 0, m = 0, dd = 0]) =>
			[
				[1, 1],
				[2, 2],
				[2, 3],
				[1, 2],
				[1, 3],
				[2, 1],
				[7, 2],
				[5, 2],
			].map(([fd = 1, fw = 1]) =>
				p(
					`ww.${yy}-${m}-${dd}.${fd}.${fw}`,
					`DatePart("ww", DateSerial(${yy}, ${m}, ${dd}), ${fd}, ${fw})`,
					() => datePart(s('ww'), d(yy, m, dd), vInt(fd), vInt(fw), env),
				),
			),
		),
	),
	p('datepart.fd0', 'DatePart("w", DateSerial(2020,8,15), 0)', () =>
		datePart(s('w'), d(2020, 8, 15), vInt(0), undefined, env),
	),
	p('datepart.fw0', 'DatePart("ww", DateSerial(2021,1,1), 2, 0)', () =>
		datePart(s('ww'), d(2021, 1, 1), vInt(2), vInt(0), env),
	),
	p('datepart.fw4', 'DatePart("ww", DateSerial(2021,1,1), 2, 4)', () =>
		datePart(s('ww'), d(2021, 1, 1), vInt(2), vInt(4), env),
	),
	p('datepart.null', 'DatePart("d", Null)', () =>
		datePart(s('d'), NULL, undefined, undefined, env),
	),
	p('datepart.neg', 'DatePart("h", CDate(-1.25))', () =>
		datePart(s('h'), vDate(-1.25), undefined, undefined, env),
	),
	p('datepart.y.leap', 'DatePart("y", DateSerial(2020,12,31))', () =>
		datePart(s('y'), d(2020, 12, 31), undefined, undefined, env),
	),
	...[1, 2, 3, 4, 5, 6, 7, 0].map((fd) =>
		p(`weekday.fd${fd}`, `Weekday(DateSerial(2020,8,15), ${fd})`, () =>
			weekday(d(2020, 8, 15), vInt(fd), env),
		),
	),
	p('weekday.default', 'Weekday(DateSerial(2020,8,15))', () =>
		weekday(d(2020, 8, 15), undefined, env),
	),
	p('weekday.bad', 'Weekday(DateSerial(2020,8,15), 8)', () =>
		weekday(d(2020, 8, 15), vInt(8), env),
	),
	p('weekday.null', 'Weekday(Null)', () => weekday(NULL, undefined, env)),
	p('weekday.str', 'Weekday("2020-08-15")', () => weekday(s('2020-08-15'), undefined, env)),
	// Part readers
	p('year', `Year(${vd(2020, 8, 15, 13, 14, 15)})`, () => year(d(2020, 8, 15, 13, 14, 15), env)),
	p('month', `Month(${vd(2020, 8, 15, 13, 14, 15)})`, () => month(d(2020, 8, 15, 13, 14, 15), env)),
	p('day', `Day(${vd(2020, 8, 15, 13, 14, 15)})`, () => day(d(2020, 8, 15, 13, 14, 15), env)),
	p('hour', `Hour(${vd(2020, 8, 15, 13, 14, 15)})`, () => hour(d(2020, 8, 15, 13, 14, 15), env)),
	p('minute', `Minute(${vd(2020, 8, 15, 13, 14, 15)})`, () =>
		minute(d(2020, 8, 15, 13, 14, 15), env),
	),
	p('second', `Second(${vd(2020, 8, 15, 13, 14, 15)})`, () =>
		second(d(2020, 8, 15, 13, 14, 15), env),
	),
	constantSeconds('second.round', '0.5 / 86400 + 10 / 86400'),
	constantSeconds('second.round2', '10.4 / 86400'),
	...[10.6, 11.5, 12.5, 59.5, 59.7, 0.5, 1.5].map((x) =>
		constantSeconds(`second.half.${x}`, `${x} / 86400`),
	),
	p(
		'second.half.variable',
		'!Dim a As Double, b As Double: a = 0.5 / 86400: b = 10 / 86400: v = Second(CDate(a + b))',
		() => second(vDbl(0.5 / 86_400 + 10 / 86_400), env),
	),
	constantSeconds('second.half.calendar', '45000 + 0.5 / 86400#'),
	p('day.midnight.neg', 'Day(CDate(-1.99999999#))', () => day(vDbl(-1.99999999), env)),
	p('day.midnight.pos', 'Day(CDate(0.99999999#))', () => day(vDbl(0.99999999), env)),
	p('day.near.latest', 'Day(CDate(2958464.99999999#))', () => day(vDbl(2_958_464.999_999_99), env)),
	p('second.near.latest', 'Second(CDate(2958465.99999999#))', () =>
		second(vDbl(2_958_465.999_999_99), env),
	),
	p('cdate.earliest.noon', 'CDate(-657434.5#)', () =>
		letAs(VT.Date, vDbl(DATE_MIN - 0.5), L, true),
	),
	p('cdate.earliest.text', 'CDate("1/1/100 12:00:00 PM")', () =>
		letAs(VT.Date, s('1/1/100 12:00:00 PM'), L),
	),
	p('cdate.earliest.invalid', 'CDate(-657435#)', () => letAs(VT.Date, vDbl(DATE_MIN - 1), L, true)),
	p('cdate.earliest.hour', 'Hour(CDate(-657434.5#))', () => hour(vDbl(DATE_MIN - 0.5), env)),
	p('cdate.earliest.floor', 'DateValue(CDate(-657434.5#))', () =>
		dateValue(letAs(VT.Date, vDbl(DATE_MIN - 0.5), L, true), env),
	),
	p('cdate.earliest.rollover', 'Day(CDate(-657434.999999#))', () =>
		day(vDbl(DATE_MIN - 0.999999), env),
	),
	p('cdate.earliest.dateadd', 'DateAdd("h", 12, CDate(-657434#))', () =>
		dateAdd(s('h'), vInt(12), vDate(DATE_MIN), env),
	),
	p('cdate.earliest.dateadd.invalid', 'DateAdd("h", -1, CDate(-657434#))', () =>
		dateAdd(s('h'), vInt(-1), vDate(DATE_MIN), env),
	),
	p('cdate.earliest.operator', 'CDate(-657434#) - 0.5', () =>
		sub(vDate(DATE_MIN), vDbl(0.5), true, env),
	),
	p('cdate.earliest.valid', 'IsDate("1/1/100 12:00:00 PM")', () =>
		isDate(s('1/1/100 12:00:00 PM'), env),
	),
	p('year.cdate.big', 'CDate(3000000)', () => letAs(VT.Date, vDbl(3_000_000), L, true)),
	p('hour.dbl', 'Hour(0.75)', () => hour(vDbl(0.75), env)),
	p('year.null', 'Year(Null)', () => year(NULL, env)),
	p('year.empty', '!Dim e As Variant: v = Year(e)', () => year({ vt: 0 }, env)),
	p('year.str', 'Year("2020-08-15")', () => year(s('2020-08-15'), env)),
	p('year.bad', 'Year("x")', () => year(s('x'), env)),
	p('year.bool', 'Year(True)', () => year(TRUE, env)),
	p('day.neg', 'Day(CDate(-1.25))', () => day(vDate(-1.25), env)),
	p('minute.big', 'Minute(2958465.99999)', () => minute(vDbl(2_958_465.999_99), env)),
	p('year.overflow', 'Year(3000000)', () => year(vDbl(3_000_000), env)),
	// Names
	...[1, 2, 7].flatMap((n) => [
		p(`weekdayname.${n}`, `WeekdayName(${n})`, () =>
			weekdayName(vInt(n), undefined, undefined, env),
		),
		p(`weekdayname.${n}.abbr`, `WeekdayName(${n}, True)`, () =>
			weekdayName(vInt(n), TRUE, undefined, env),
		),
		p(`weekdayname.${n}.mon`, `WeekdayName(${n}, False, vbMonday)`, () =>
			weekdayName(vInt(n), FALSE, vInt(2), env),
		),
		p(`weekdayname.${n}.sat`, `WeekdayName(${n}, False, 7)`, () =>
			weekdayName(vInt(n), FALSE, vInt(7), env),
		),
	]),
	p('weekdayname.0', 'WeekdayName(0)', () => weekdayName(vInt(0), undefined, undefined, env)),
	p('weekdayname.8', 'WeekdayName(8)', () => weekdayName(vInt(8), undefined, undefined, env)),
	p('weekdayname.fd8', 'WeekdayName(1, False, 8)', () => weekdayName(vInt(1), FALSE, vInt(8), env)),
	...[1, 9, 12].flatMap((n) => [
		p(`monthname.${n}`, `MonthName(${n})`, () => monthName(vInt(n), undefined, env)),
		p(`monthname.${n}.abbr`, `MonthName(${n}, True)`, () => monthName(vInt(n), TRUE, env)),
	]),
	p('monthname.0', 'MonthName(0)', () => monthName(vInt(0), undefined, env)),
	p('monthname.13', 'MonthName(13)', () => monthName(vInt(13), undefined, env)),
	p('monthname.str', 'MonthName("2")', () => monthName(s('2'), undefined, env)),
	p('monthname.abbr.num', 'MonthName(2, 1)', () => monthName(vInt(2), vInt(1), env)),
	p('isdate.date', 'IsDate(Date)', () => vBool(true)),
	p('isdate.num', 'IsDate(45000)', () => isDate(vInt(45_000), env)),
];
