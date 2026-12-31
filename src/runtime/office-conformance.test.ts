// Asserts this runtime against values captured from real Excel VBA (see
// office-capture/capture-excel.ps1). Each area pairs probes/<area>.ts with expected/<area>.json.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { repr, type Probe } from './office-capture/probe';

const root = fileURLToPath(new URL('./office-capture/', import.meta.url));
const areas = readdirSync(join(root, 'expected'))
	.filter((f) => f.endsWith('.json'))
	.map((f) => f.slice(0, -5));

const loaded = await Promise.all(
	areas.map(async (area) => {
		const expected = JSON.parse(readFileSync(join(root, 'expected', `${area}.json`), 'utf8')) as {
			results: Record<string, string>;
			capturedOn?: string;
		};
		const { probes } = (await import(`./office-capture/probes/${area}.ts`)) as {
			probes: readonly Probe[];
		};
		return { area, ...expected, probes };
	}),
);

for (const { area, results, capturedOn, probes } of loaded) {
	describe(`VBA conformance (Excel): ${area}`, () => {
		// `CDate("4 mar")` is a day of the current year: the one Excel was asked in.
		beforeAll(() => {
			if (capturedOn)
				vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${capturedOn}T12:00:00`) });
		});
		afterAll(() => {
			vi.useRealTimers();
		});
		it('has a captured value for every probe', () => {
			expect(probes.filter((p) => !(p.id in results)).map((p) => p.id)).toEqual([]);
		});
		for (const probe of probes) {
			const want = results[probe.id];
			if (want === undefined) continue;
			it(probe.id, () => {
				expect(`${probe.vba} => ${repr(probe.run)}`).toBe(`${probe.vba} => ${want}`);
			});
		}
	});
}
