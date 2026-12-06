// The interpreter against the Excel-captured conformance corpus (src/conformance). Every case must
// match Excel's output, result and final error; a case listed in KNOWN_GAPS is expected to fail,
// with the reason, until the gap closes (vitest then reports it so it can be removed here).
import { describe, expect, it } from 'vitest';
import { loadConformanceCases, runConformanceCase } from '../conformance/run';
import { createInterpreter } from './program';

const KNOWN_GAPS: Readonly<Record<string, string>> = {
	class_as_new: 'Class_Terminate of objects held in arrays or collections never runs',
	class_init_terminate: 'Class_Terminate of objects held in arrays or collections never runs',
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
