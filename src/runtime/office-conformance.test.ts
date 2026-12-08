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

/**
 * Known differences from Office, by area and probe id, with the reason. Each still runs and must
 * keep failing (`it.fails`), so fixing one forces its removal from this list.
 */
const KNOWN: Record<string, string> = {
	'numbers/cdbl.0e308':
		'Office reads CDbl("0E308") as 1.28822975391943E-231 although 0E307 and 0E50 are 0; no rule found',
	'datetime/second.round':
		'Excel constant-folds the date argument differently; the equivalent Double variables give 11 in both runtimes',
};

for (const { area, results, probes } of loaded) {
	describe(`VBA conformance (Excel): ${area}`, () => {
		it('has a captured value for every probe', () => {
			expect(probes.filter((p) => !(p.id in results)).map((p) => p.id)).toEqual([]);
		});
		for (const probe of probes) {
			const want = results[probe.id];
			if (want === undefined) continue;
			const known = KNOWN[`${area}/${probe.id}`];
			(known ? it.fails : it)(known ? `${probe.id} (known: ${known})` : probe.id, () => {
				expect(`${probe.vba} => ${repr(probe.run)}`).toBe(`${probe.vba} => ${want}`);
			});
		}
	});
}
