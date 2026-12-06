// Format, Format$, FormatNumber, FormatCurrency, FormatPercent and FormatDateTime.
import { partsToSerial } from '../../date-serial';
import {
	format,
	formatCurrency,
	formatDateTime,
	formatNumber,
	formatPercent,
	formatS,
} from '../../format';
import { DEFAULT_LIMITS } from '../../limits';
import type { VbaEnv } from '../../session';
import {
	EMPTY,
	FALSE,
	NULL,
	TRUE,
	vCur,
	vDate,
	vDbl,
	vDec,
	vInt,
	vLng,
	vSng,
	vStr,
	type Value,
} from '../../value';
import { CAPTURE_LOCALE, type Probe } from '../probe';

const ENV: VbaEnv = { locale: CAPTURE_LOCALE, limits: DEFAULT_LIMITS };
const q = (s: string): string => `"${s.replaceAll('"', '""')}"`;
const s = vStr;
const n = vInt;

interface Sample {
	readonly name: string;
	readonly vba: string;
	readonly value: Value;
}

const sample = (name: string, vba: string, value: Value): Sample => ({ name, vba, value });

const NUMBERS: readonly Sample[] = [
	sample('0', '0', n(0)),
	sample('1', '1', n(1)),
	sample('-1', '-1', n(-1)),
	sample('0.5', '0.5', vDbl(0.5)),
	sample('1.5', '1.5', vDbl(1.5)),
	sample('2.5', '2.5', vDbl(2.5)),
	sample('-2.5', '-2.5', vDbl(-2.5)),
	sample('1234.5678', '1234.5678', vDbl(1234.5678)),
	sample('-1234.5678', '-1234.5678', vDbl(-1234.5678)),
	sample('0.005', '0.005', vDbl(0.005)),
	sample('0.015', '0.015', vDbl(0.015)),
	sample('0.125', '0.125', vDbl(0.125)),
	sample('1e20', '1E+20', vDbl(1e20)),
	sample('1e-20', '1E-20', vDbl(1e-20)),
	sample('big', '123456789012345678#', vDbl(123456789012345678)),
	sample('small', '0.0000123456789', vDbl(0.0000123456789)),
	sample('cur', 'CCur(1234.5678)', vCur(12_345_678n)),
	sample('dec', 'CDec("12345678901234567890.125")', vDec(12_345_678_901_234_567_890_125n, 3)),
	sample('sng', 'CSng(1.15)', vSng(1.15)),
	sample('true', 'True', TRUE),
	sample('false', 'False', FALSE),
	sample('empty', 'Empty', EMPTY),
	sample('null', 'Null', NULL),
	sample('str', '"123.45"', s('123.45')),
	sample('word', '"abc"', s('abc')),
	sample('lng', '1234567', vLng(1_234_567)),
];

const NUMBER_FORMATS: readonly string[] = [
	'0',
	'0.00',
	'#,##0',
	'#,##0.00',
	'#.##',
	'#',
	'0%',
	'0.0%',
	'0.00E+00',
	'0.00E-00',
	'0.0e+0',
	'##0.0E+0',
	'$#,##0.00;($#,##0.00)',
	'0;-0;\\Z\\e\\r\\o',
	'0;;',
	'0.00;(0.00);"zero";"null"',
	'#,##0,',
	'#,##0,,',
	'000-00-0000',
	'\\$0',
	'+0',
	'0 "units"',
	'0.0#',
	'.00',
	'00.00',
	'General Number',
	'Currency',
	'Fixed',
	'Standard',
	'Percent',
	'Scientific',
	'Yes/No',
	'True/False',
	'On/Off',
];

const date = (y: number, m: number, d: number, h = 0, mi = 0, se = 0): Value =>
	vDate(partsToSerial(y, m, d, h, mi, se));

const DATES: readonly Sample[] = [
	sample('dt', 'DateSerial(2020,1,5) + TimeSerial(14,7,9)', date(2020, 1, 5, 14, 7, 9)),
	sample('morning', 'DateSerial(2021,12,31) + TimeSerial(9,5,3)', date(2021, 12, 31, 9, 5, 3)),
	sample('midnight', 'DateSerial(2024,2,29)', date(2024, 2, 29)),
	sample('zero', 'CDate(0)', vDate(0)),
	sample('quarter', 'CDate(0.25)', vDate(0.25)),
	sample('noon', 'TimeSerial(12,0,0)', vDate(0.5)),
	sample('neg', 'CDate(-1.25)', vDate(-1.25)),
	sample('y100', 'DateSerial(100,1,1)', date(100, 1, 1)),
	sample('y9999', 'DateSerial(9999,12,31) + TimeSerial(23,59,59)', date(9999, 12, 31, 23, 59, 59)),
	sample('num', '43835.5', vDbl(43_835.5)),
];

const DATE_FORMATS: readonly string[] = [
	'c',
	'd',
	'dd',
	'ddd',
	'dddd',
	'ddddd',
	'dddddd',
	'aaaa',
	'w',
	'ww',
	'm',
	'mm',
	'mmm',
	'mmmm',
	'q',
	'y',
	'yy',
	'yyyy',
	'h',
	'hh',
	'n',
	'nn',
	's',
	'ss',
	'ttttt',
	'h:m:s',
	'hh:mm:ss',
	'h:mm AM/PM',
	'h:mm am/pm',
	'h:mm A/P',
	'h:mm a/p',
	'h AMPM',
	'mm/dd/yyyy',
	'dd.mm.yyyy',
	'yyyy-mm-dd hh:nn:ss',
	'd mmm yyyy',
	'mmm d, yyyy',
	'dddd, mmmm dd',
	'hh\\h mm\\m',
	'mm:ss',
	'yyyymmdd',
	'ddddd ttttt',
	'"Q"q yyyy',
	'General Date',
	'Long Date',
	'Medium Date',
	'Short Date',
	'Long Time',
	'Medium Time',
	'Short Time',
];

const STRINGS: readonly [string, string][] = [
	['abc', '@@@@@'],
	['abc', '&&&&&'],
	['abc', '!@@@@@'],
	['abc', '!&&&&&'],
	['Hello', '>'],
	['Hello', '<'],
	['Hello', '>@'],
	['Hello', '<&'],
	['5551234567', '(@@@) @@@-@@@@'],
	['abcdef', '@@'],
	['abcdef', '!@@'],
	['ab', '@-@-@'],
	['ab', '&-&-&'],
	['', '@;"empty"'],
	['x', '@;"empty"'],
	['abc', '"<"@">"'],
	['abc', '\\@@'],
	['123', '@@@@@'],
	['abc', '0.00'],
	['12.5', '0.00'],
];

const probes: Probe[] = [];
const add = (id: string, vba: string, run: () => Value): void => {
	probes.push({ id, vba, run });
};

for (const v of NUMBERS) {
	NUMBER_FORMATS.forEach((f, i) => {
		add(`num.${v.name}.${i}`, `Format(${v.vba}, ${q(f)})`, () =>
			format(v.value, s(f), undefined, undefined, ENV),
		);
	});
}
for (const v of DATES) {
	DATE_FORMATS.forEach((f, i) => {
		add(`date.${v.name}.${i}`, `Format(${v.vba}, ${q(f)})`, () =>
			format(v.value, s(f), undefined, undefined, ENV),
		);
	});
}
STRINGS.forEach(([text, f], i) => {
	add(`str.${i}`, `Format(${q(text)}, ${q(f)})`, () =>
		format(s(text), s(f), undefined, undefined, ENV),
	);
});

// No format string.
for (const v of [
	...NUMBERS,
	...DATES,
	sample('third', '1/3', vDbl(1 / 3)),
	sample('sthird', 'CSng(1/3)', vSng(1 / 3)),
	sample('m0.5', '-0.5', vDbl(-0.5)),
	sample('15digits', '123456789012345#', vDbl(123456789012345)),
]) {
	add(`plain.${v.name}`, `Format(${v.vba})`, () =>
		format(v.value, undefined, undefined, undefined, ENV),
	);
}

// Format$ and odd format strings.
add('fmtS.null', 'Format$(Null, "0")', () => formatS(NULL, s('0'), undefined, undefined, ENV));
add('fmtS.num', 'Format$(1.5, "0.0")', () =>
	formatS(vDbl(1.5), s('0.0'), undefined, undefined, ENV),
);
add('fmtS.empty', 'Format$(Empty)', () => formatS(EMPTY, undefined, undefined, undefined, ENV));
add('odd.empty.fmt', 'Format(12.5, "")', () =>
	format(vDbl(12.5), s(''), undefined, undefined, ENV),
);
add('odd.semis', 'Format(-5, ";;;")', () => format(n(-5), s(';;;'), undefined, undefined, ENV));
add('odd.negempty', 'Format(-5, "0;")', () => format(n(-5), s('0;'), undefined, undefined, ENV));
add('odd.zeroempty', 'Format(0, "0;-0;")', () =>
	format(n(0), s('0;-0;'), undefined, undefined, ENV),
);
add('odd.literal', 'Format(5, "abc")', () => format(n(5), s('abc'), undefined, undefined, ENV));
add('odd.date.num', 'Format(5, "yyyy")', () => format(n(5), s('yyyy'), undefined, undefined, ENV));
add('odd.num.on.date', 'Format(DateSerial(2020,1,5), "0.00")', () =>
	format(date(2020, 1, 5), s('0.00'), undefined, undefined, ENV),
);
add('odd.str.date', 'Format("2020-01-05", "dd mmm")', () =>
	format(s('2020-01-05'), s('dd mmm'), undefined, undefined, ENV),
);
add('odd.bool.num', 'Format(True, "0.00")', () =>
	format(TRUE, s('0.00'), undefined, undefined, ENV),
);
add('odd.percent.lit', 'Format(0.5, "0\\%")', () =>
	format(vDbl(0.5), s('0\\%'), undefined, undefined, ENV),
);
add('odd.many.decimals', 'Format(1.23456789, "0.000000000000000000")', () =>
	format(vDbl(1.23456789), s('0.000000000000000000'), undefined, undefined, ENV),
);
add('odd.scaling.decimal', 'Format(1234567, "0.0,,")', () =>
	format(vLng(1_234_567), s('0.0,,'), undefined, undefined, ENV),
);
add('odd.exp.neg', 'Format(-0.000123, "0.00E+00")', () =>
	format(vDbl(-0.000123), s('0.00E+00'), undefined, undefined, ENV),
);
add('odd.exp.zero', 'Format(0, "0.00E+00")', () =>
	format(n(0), s('0.00E+00'), undefined, undefined, ENV),
);
add('odd.round.neg', 'Format(-0.4, "0")', () =>
	format(vDbl(-0.4), s('0'), undefined, undefined, ENV),
);
add('odd.round.neg2', 'Format(-0.004, "0.00")', () =>
	format(vDbl(-0.004), s('0.00'), undefined, undefined, ENV),
);
add('odd.round.half', 'Format(0.5, "0")', () =>
	format(vDbl(0.5), s('0'), undefined, undefined, ENV),
);
add('odd.round.1.005', 'Format(1.005, "0.00")', () =>
	format(vDbl(1.005), s('0.00'), undefined, undefined, ENV),
);
add('odd.round.2.675', 'Format(2.675, "0.00")', () =>
	format(vDbl(2.675), s('0.00'), undefined, undefined, ENV),
);
add('odd.hash.zero', 'Format(0, "#")', () => format(n(0), s('#'), undefined, undefined, ENV));
add('odd.hash.dot', 'Format(0.5, "#.#")', () =>
	format(vDbl(0.5), s('#.#'), undefined, undefined, ENV),
);
add('odd.group.mid', 'Format(1234567, "0,0")', () =>
	format(vLng(1_234_567), s('0,0'), undefined, undefined, ENV),
);
add('odd.digits.literal', 'Format(1234, "0-0-0")', () =>
	format(n(1234), s('0-0-0'), undefined, undefined, ENV),
);
add('odd.slash.date', 'Format(DateSerial(2020,1,5), "yyyy/mm/dd")', () =>
	format(date(2020, 1, 5), s('yyyy/mm/dd'), undefined, undefined, ENV),
);
add('odd.colon.time', 'Format(TimeSerial(1,2,3), "h:nn:ss")', () =>
	format(vDate(partsToSerial(1899, 12, 30, 1, 2, 3)), s('h:nn:ss'), undefined, undefined, ENV),
);
add('odd.ampm.lower', 'Format(TimeSerial(13,0,0), "h ampm")', () =>
	format(vDate(0.5 + 1 / 24), s('h ampm'), undefined, undefined, ENV),
);
add('odd.m.after.h', 'Format(TimeSerial(13,4,0), "h m")', () =>
	format(vDate((13 * 60 + 4) / 1440), s('h m'), undefined, undefined, ENV),
);
add('odd.mm.before.ss', 'Format(TimeSerial(13,4,5), "mm ss")', () =>
	format(vDate((13 * 3600 + 4 * 60 + 5) / 86_400), s('mm ss'), undefined, undefined, ENV),
);
add('odd.date.sections', 'Format(DateSerial(2020,1,5), "yyyy;\\n\\e\\g")', () =>
	format(date(2020, 1, 5), s('yyyy;\\n\\e\\g'), undefined, undefined, ENV),
);
add('odd.cur.named', 'Format(-1234.5, "Currency")', () =>
	format(vDbl(-1234.5), s('Currency'), undefined, undefined, ENV),
);
add('odd.named.case', 'Format(1234.5, "standard")', () =>
	format(vDbl(1234.5), s('standard'), undefined, undefined, ENV),
);

// First day of week and first week of year.
const weekDates: readonly [string, Value][] = [
	['DateSerial(2021,1,1)', date(2021, 1, 1)],
	['DateSerial(2021,1,4)', date(2021, 1, 4)],
	['DateSerial(2020,12,31)', date(2020, 12, 31)],
	['DateSerial(2019,12,30)', date(2019, 12, 30)],
	['DateSerial(2024,12,30)', date(2024, 12, 30)],
];
weekDates.forEach(([vba, value], i) => {
	for (const [fd, fw] of [
		[1, 1],
		[2, 1],
		[2, 2],
		[2, 3],
		[7, 2],
	] as const) {
		add(`week.${i}.${fd}.${fw}`, `Format(${vba}, "w ww", ${fd}, ${fw})`, () =>
			format(value, s('w ww'), n(fd), n(fw), ENV),
		);
	}
});

// FormatNumber, FormatCurrency, FormatPercent, FormatDateTime.
const T = n(-1);
const F = n(0);
const fnCases: readonly [string, () => Value][] = [
	[
		'FormatNumber(1234.5678)',
		() => formatNumber(vDbl(1234.5678), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(1234.5678, 0)',
		() => formatNumber(vDbl(1234.5678), n(0), undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(1234.5, 3)',
		() => formatNumber(vDbl(1234.5), n(3), undefined, undefined, undefined, ENV),
	],
	['FormatNumber(-1234.5, 2, 0, -1, 0)', () => formatNumber(vDbl(-1234.5), n(2), F, T, F, ENV)],
	['FormatNumber(0.5, 2, 0)', () => formatNumber(vDbl(0.5), n(2), F, undefined, undefined, ENV)],
	['FormatNumber(0.5, 2, -1)', () => formatNumber(vDbl(0.5), n(2), T, undefined, undefined, ENV)],
	['FormatNumber(-0.5, 2, 0, -1)', () => formatNumber(vDbl(-0.5), n(2), F, T, undefined, ENV)],
	[
		'FormatNumber(0.125, 2)',
		() => formatNumber(vDbl(0.125), n(2), undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(0.135, 2)',
		() => formatNumber(vDbl(0.135), n(2), undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(2.5, 0)',
		() => formatNumber(vDbl(2.5), n(0), undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(-0.001, 2)',
		() => formatNumber(vDbl(-0.001), n(2), undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber("12")',
		() => formatNumber(s('12'), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber("abc")',
		() => formatNumber(s('abc'), undefined, undefined, undefined, undefined, ENV),
	],
	['FormatNumber(Null)', () => formatNumber(NULL, undefined, undefined, undefined, undefined, ENV)],
	[
		'FormatNumber(Empty)',
		() => formatNumber(EMPTY, undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(1E+20)',
		() => formatNumber(vDbl(1e20), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatNumber(1234567.891, -1)',
		() => formatNumber(vDbl(1234567.891), n(-1), undefined, undefined, undefined, ENV),
	],
	['FormatNumber(1, 30)', () => formatNumber(n(1), n(30), undefined, undefined, undefined, ENV)],
	['FormatNumber(1, -2)', () => formatNumber(n(1), n(-2), undefined, undefined, undefined, ENV)],
	['FormatNumber(True)', () => formatNumber(TRUE, undefined, undefined, undefined, undefined, ENV)],
	[
		'FormatNumber(CCur(-5.125), 2)',
		() => formatNumber(vCur(-51_250n), n(2), undefined, undefined, undefined, ENV),
	],
	[
		'FormatCurrency(-1234.5)',
		() => formatCurrency(vDbl(-1234.5), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatCurrency(1234.5)',
		() => formatCurrency(vDbl(1234.5), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatCurrency(1234.5, 0)',
		() => formatCurrency(vDbl(1234.5), n(0), undefined, undefined, undefined, ENV),
	],
	[
		'FormatCurrency(-1234.5, 2, -1, 0)',
		() => formatCurrency(vDbl(-1234.5), n(2), T, F, undefined, ENV),
	],
	[
		'FormatCurrency(0.5, 2, 0)',
		() => formatCurrency(vDbl(0.5), n(2), F, undefined, undefined, ENV),
	],
	[
		'FormatCurrency(1234567, , , , 0)',
		() => formatCurrency(vLng(1_234_567), undefined, undefined, undefined, F, ENV),
	],
	[
		'FormatPercent(0.1234)',
		() => formatPercent(vDbl(0.1234), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatPercent(0.1234, 1)',
		() => formatPercent(vDbl(0.1234), n(1), undefined, undefined, undefined, ENV),
	],
	[
		'FormatPercent(-0.5, 0, , -1)',
		() => formatPercent(vDbl(-0.5), n(0), undefined, T, undefined, ENV),
	],
	[
		'FormatPercent(12.5)',
		() => formatPercent(vDbl(12.5), undefined, undefined, undefined, undefined, ENV),
	],
	[
		'FormatPercent(0.005, 2, 0)',
		() => formatPercent(vDbl(0.005), n(2), F, undefined, undefined, ENV),
	],
	[
		'FormatDateTime(DateSerial(2020,1,5) + TimeSerial(14,7,9))',
		() => formatDateTime(date(2020, 1, 5, 14, 7, 9), undefined, ENV),
	],
	[
		'FormatDateTime(DateSerial(2020,1,5) + TimeSerial(14,7,9), 1)',
		() => formatDateTime(date(2020, 1, 5, 14, 7, 9), n(1), ENV),
	],
	[
		'FormatDateTime(DateSerial(2020,1,5) + TimeSerial(14,7,9), 2)',
		() => formatDateTime(date(2020, 1, 5, 14, 7, 9), n(2), ENV),
	],
	[
		'FormatDateTime(DateSerial(2020,1,5) + TimeSerial(14,7,9), 3)',
		() => formatDateTime(date(2020, 1, 5, 14, 7, 9), n(3), ENV),
	],
	[
		'FormatDateTime(DateSerial(2020,1,5) + TimeSerial(14,7,9), 4)',
		() => formatDateTime(date(2020, 1, 5, 14, 7, 9), n(4), ENV),
	],
	['FormatDateTime(CDate(0.25))', () => formatDateTime(vDate(0.25), undefined, ENV)],
	['FormatDateTime(DateSerial(2020,1,5))', () => formatDateTime(date(2020, 1, 5), undefined, ENV)],
	['FormatDateTime(DateSerial(2020,1,5), 5)', () => formatDateTime(date(2020, 1, 5), n(5), ENV)],
	['FormatDateTime("2020-01-05 14:07", 4)', () => formatDateTime(s('2020-01-05 14:07'), n(4), ENV)],
	['FormatDateTime(Null)', () => formatDateTime(NULL, undefined, ENV)],
	['FormatDateTime("abc")', () => formatDateTime(s('abc'), undefined, ENV)],
];
fnCases.forEach(([vba, run], i) => add(`fn.${i}`, vba, run));

export { probes };
