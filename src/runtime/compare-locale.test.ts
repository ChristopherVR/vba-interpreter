import { describe, expect, it } from 'vitest';
import { inStr, replace, strComp, vInt, vLng, vStr } from './index';

describe('locale IDs as Compare', () => {
	const at = (a: string, b: string, id: number) => inStr(vInt(1), vStr(a), vStr(b), vLng(id));

	// Observed in desktop Excel 16.0.20625: passing a Windows LCID as Compare (including Turkish
	// 1055 and Azerbaijani 1068) compares case-insensitively with the shared non-linguistic rules,
	// so "i" matches "I" and does not match "İ" (U+0130) or "ı" (U+0131).
	it('uses the shared text rules for locale IDs, including Turkish and Azerbaijani', () => {
		expect(at('TITLE', 'i', 1033)).toEqual(vLng(2));
		for (const id of [1055, 1068]) {
			expect(at('TITLE', 'i', id)).toEqual(vLng(2));
			expect(at('TITLE', 'ı', id)).toEqual(vLng(0));
			expect(at('TİTLE', 'i', id)).toEqual(vLng(0));
			expect(at('straße', 'SS', id)).toEqual(vLng(5));
			expect(strComp(vStr('İ'), vStr('i'), vLng(id))).toEqual(vInt(1));
			expect(strComp(vStr('I'), vStr('i'), vLng(id))).toEqual(vInt(0));
		}
		expect(replace(vStr('Iı İi'), vStr('ı'), vStr('-'), undefined, undefined, vLng(1055))).toEqual(
			vStr('I- İi'),
		);
	});
});
