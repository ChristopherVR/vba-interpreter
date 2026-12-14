// Asserts this runtime against values captured from real Excel VBA (see
// office-capture/capture-excel.ps1). Each area pairs probes/<area>.ts with expected/<area>.json.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { repr, type Probe } from './office-capture/probe';

const root = fileURLToPath(new URL('./office-capture/', import.meta.url));
const areas = readdirSync(join(root, 'expected'))
	.filter((f) => f.endsWith('.json'))
	.map((f) => f.slice(0, -5));

const loaded = await Promise.all(
	areas.map(async (area) => {
		const expected = JSON.parse(readFileSync(join(root, 'expected', `${area}.json`), 'utf8')) as {
			results: Record<string, string>;
		};
		const { probes } = (await import(`./office-capture/probes/${area}.ts`)) as {
			probes: readonly Probe[];
		};
		return { area, results: expected.results, probes };
	}),
);

for (const { area, results, probes } of loaded) {
	describe(`VBA conformance (Excel): ${area}`, () => {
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
