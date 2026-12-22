import { describe, expect, it } from 'vitest';
import { inStr, replace, strComp, vInt, vLng, vStr } from './index';

describe('locale IDs as Compare', () => {
	const at = (a: string, b: string, id: number) => inStr(vInt(1), vStr(a), vStr(b), vLng(id));

	it('uses the shared text rules, and the dotless i of Turkish and Azerbaijani', () => {
		expect(at('TITLE', 'i', 1033)).toEqual(vLng(2));
		for (const id of [1055, 1068]) {
			expect(at('TITLE', 'i', id)).toEqual(vLng(0));
			expect(at('TITLE', 'ı', id)).toEqual(vLng(2));
			expect(at('TİTLE', 'i', id)).toEqual(vLng(2));
			expect(at('straße', 'SS', id)).toEqual(vLng(5));
			expect(strComp(vStr('İ'), vStr('i'), vLng(id))).toEqual(vInt(0));
			expect(strComp(vStr('I'), vStr('i'), vLng(id))).not.toEqual(vInt(0));
		}
		expect(replace(vStr('Iı İi'), vStr('ı'), vStr('-'), undefined, undefined, vLng(1055))).toEqual(
			vStr('-- İi'),
		);
	});
});
