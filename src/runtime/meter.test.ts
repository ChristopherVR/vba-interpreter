// Big operations report their work to the environment's meter (an executor's time limit reads
// it), small ones report nothing.
import { describe, expect, it } from 'vitest';
import { VbaArray } from './array';
import { cat } from './concat';
import { makeEnv, WORK_REPORT_MIN } from './env';
import { like } from './like';
import { replace, split } from './strings-search';
import { space, uCase } from './strings';
import { vLng, vStr } from './value';

function metered() {
	const charges: number[] = [];
	const env = makeEnv({ meter: { charge: (n) => void charges.push(n) } });
	return { env, charges };
}

describe('work meter', () => {
	it('charges big string operations in proportion to their size', () => {
		const { env, charges } = metered();
		const big = vStr('a'.repeat(100_000));
		replace(big, vStr('a'), vStr('b'), undefined, undefined, undefined, 0, env);
		split(big, vStr('a'), undefined, undefined, 0, env);
		cat(big, big, env);
		uCase(big, env);
		like(big, vStr('*b'), 0, env);
		space(vLng(50_000), env);
		expect(charges).toEqual([100_000, 100_000, 200_000, 100_000, 100_000, 50_000]);
	});

	it('charges array allocations and stays silent for small work', () => {
		const { env, charges } = metered();
		new VbaArray(3, [{ lo: 1, hi: 10_000 }], { env });
		new VbaArray(3, [{ lo: 1, hi: 10 }], { env });
		cat(vStr('a'), vStr('b'), env);
		expect(charges).toEqual([10_000]);
		expect(WORK_REPORT_MIN).toBeGreaterThan(10);
	});
});
