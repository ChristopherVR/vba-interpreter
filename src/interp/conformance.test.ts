// The interpreter against the Excel-captured conformance corpus (src/conformance). Every case must
// match Excel's output, result and final error; a case listed in KNOWN_GAPS is expected to fail,
// with the reason, until the gap closes (vitest then reports it so it can be removed here).
import { describe, expect, it } from 'vitest';
import { loadConformanceCases, runConformanceCase } from '../conformance/run';
import { createInterpreter } from './program';

const KNOWN_GAPS: Readonly<Record<string, string>> = {
	class_as_new: 'Class_Terminate of objects held in arrays or collections never runs',
	class_init_terminate: 'Class_Terminate of objects held in arrays or collections never runs',
	array_redim_preserve_rules:
		'runtime: ReDim Preserve of a Variant array may change its lower bound',
	coerce_currency: 'runtime: CCur rounds the binary value instead of the decimal form',
	coerce_overflow_errors: 'runtime: CDate of an out-of-range number raises 6, Excel 13',
	coerce_string_to_number: 'runtime: Val("&HFFFF&") is -1, Excel 65535',
	coll_remove_errors: 'runtime: Let on a Collection item raises 383, Excel 424',
	err_error_function_cverr: 'runtime: CStr of an Error value raises 13',
	err_numbers_catalog: 'runtime: Collection argument-count and missing-member errors',
	fmt_number_patterns: 'runtime: Format sections with literal text and the Null section',
	udt_nested_copy: 'runtime: fixed-length String fields of a record start as spaces, not NULs',
};

const cases = loadConformanceCases().filter((c) => c.expected !== undefined);

describe('conformance corpus', () => {
	it('has the captured corpus', () => {
		expect(cases.length).toBeGreaterThanOrEqual(150);
	});

	for (const c of cases) {
		const gap = KNOWN_GAPS[c.name];
		const check = async () => {
			const actual = await runConformanceCase(createInterpreter, c);
			expect({
				output: actual.output,
				result: actual.result,
				error: actual.error,
				ended: actual.ended,
			}).toEqual(c.expected);
		};
		if (gap) it.fails(`${c.name} (known gap: ${gap})`, check);
		else it(c.name, check);
	}
});
