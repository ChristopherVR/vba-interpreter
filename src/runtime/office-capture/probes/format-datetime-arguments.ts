import { arrayOf } from '../../array-build';
import { newCollection } from '../../collection';
import { partsToSerial } from '../../date-serial';
import { formatDateTime } from '../../format-fn';
import {
	EMPTY,
	FALSE,
	NOTHING,
	NULL,
	TRUE,
	vArr,
	vDate,
	vDbl,
	vErr,
	vStr,
	type Value,
} from '../../value';
import { CAPTURE_ENV as env, type Probe } from '../probe';

type DateCase = readonly [id: string, source: string, value: () => Value, setup?: string];
type FormatCase = readonly [id: string, source: string, value: Value | undefined];

const number = (id: string, serial: number, source = String(serial)): DateCase => [
	id,
	source,
	() => vDbl(serial),
];

const text = (id: string, value: string): DateCase => [id, `"${value}"`, () => vStr(value)];

const dates: readonly DateCase[] = [
	['leap-date-time', '#2/29/2024 1:05:07 PM#', () => vDate(partsToSerial(2024, 2, 29, 13, 5, 7))],
	['empty', 'Empty', () => EMPTY],
	['null', 'Null', () => NULL],
	['nothing', 'arg', () => NOTHING, 'Dim arg As Object'],
	['collection', 'arg', () => newCollection(env), 'Dim arg As New Collection'],
	['bad-type', 'CVErr(5)', () => vErr(5)],
	['array', 'Array(1)', () => vArr(arrayOf([vDbl(1)]))],
	['true', 'True', () => TRUE],
	['false', 'False', () => FALSE],
	text('numeric-text', '1'),
	text('blank-text', ''),
	text('invalid-text', 'bad'),
	text('named-date-text', '2024-02-29 13:05:07'),
	text('min-text', '0100-01-01'),
	text('outside-number-text', '3000000'),
	text('double-overflow-text', '1E400'),
	number('zero', 0),
	number('time', 0.25),
	number('negative-time', -0.25),
	number('pre-epoch', -1.25),
	number('min-day', -657_434, '-657434#'),
	number('min-day-evening', -657_434.999, '-657434.999#'),
	number('too-early', -657_435, '-657435#'),
	number('last-day-evening', 2_958_465.99, '2958465.99#'),
	number('too-late', 2_958_466, '2958466#'),
];

const fmt: readonly FormatCase[] = [
	['omitted', '', undefined],
	['empty-format', 'Empty', EMPTY],
	['null-format', 'Null', NULL],
	['bad-text-format', '"bad"', vStr('bad')],
	['text-format', '"2"', vStr('2')],
	['error-format', 'CVErr(6)', vErr(6)],
	['boolean-format', 'True', TRUE],
	['negative-half-format', '-0.5', vDbl(-0.5)],
	['short-time-half-format', '4.5', vDbl(4.5)],
	['above-rounding-limit', '4.5000001', vDbl(4.5000001)],
	['invalid-format', '5', vDbl(5)],
	['wide-positive-format', '32768', vDbl(32768)],
	['wide-negative-format', '-32769', vDbl(-32769)],
	['max-long-format', '2147483647#', vDbl(2147483647)],
	['min-long-format', '-2147483648#', vDbl(-2147483648)],
	['overflow-format', '2147483648#', vDbl(2147483648)],
	['underflow-format', '-2147483649#', vDbl(-2147483649)],
	...([0, 1, 2, 3, 4] as const).map((value): FormatCase => [
		String(value),
		String(value),
		vDbl(value),
	]),
];

export const probes: readonly Probe[] = dates.flatMap(([dateId, date, value, setup]) =>
	fmt.map(([formatId, source, format]) => {
		const call = `FormatDateTime(${date}${source === '' ? '' : `, ${source}`})`;
		return {
			id: `${dateId}.${formatId}`,
			vba: setup === undefined ? call : `!\n${setup}\nv = ${call}`,
			run: () => formatDateTime(value(), format, env),
		};
	}),
);
