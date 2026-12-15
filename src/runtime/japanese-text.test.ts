import { expect, it, vi } from 'vitest';
import { MISSING, NULL, makeEnv, makeLimits, makeLocale, strConv, vInt, vLng, vStr } from './index';
import { packBytes } from './binary-string';
import { DEFAULT_ENV } from './env';

const jp = vInt(1041);
function packed(hex: string) {
	const bytes = Buffer.from(hex, 'hex');
	return packBytes(bytes.length, (i) => bytes[i]!, DEFAULT_ENV);
}

// Excel 16.0.20625, blank standard module on an English installation.
// Pass each Unicode input as a String, use StrConv(input, mode, 1041)
// and read the result with AscB(MidB$(result, i, 1)) to preserve odd bytes.
const input = 'abC 12!ｶﾞﾊﾟカタあａｂＣ';
it.each([
	[1, 'ABC 12!ｶﾞﾊﾟカタあＡＢＣ'],
	[2, 'abc 12!ｶﾞﾊﾟカタあａｂｃ'],
	[3, 'Abc 12!ｶﾞﾊﾟカタあａｂｃ'],
	[4, 'ａｂＣ　１２！ガパカタあａｂＣ'],
	[5, 'ＡＢＣ　１２！ガパカタあＡＢＣ'],
	[7, 'Ａｂｃ　１２！ガパカタあａｂｃ'],
	[8, 'abC 12!ｶﾞﾊﾟｶﾀあabC'],
	[9, 'ABC 12!ｶﾞﾊﾟｶﾀあABC'],
	[16, 'abC 12!ｶﾞﾊﾟカタアａｂＣ'],
	[20, 'ａｂＣ　１２！ガパカタアａｂＣ'],
	[24, 'abC 12!ｶﾞﾊﾟｶﾀｱabC'],
	[32, 'abC 12!ｶﾞﾊﾟかたあａｂＣ'],
	[36, 'ａｂＣ　１２！がぱかたあａｂＣ'],
	[40, 'abC 12!ｶﾞﾊﾟかたあabC'],
] as const)('converts mixed kana, ASCII and fullwidth text with mode %i', (mode, expected) => {
	expect(strConv(vStr(input), vInt(mode), jp)).toEqual(vStr(expected));
});

it.each([
	['ｳﾞｶﾞﾊﾟﾜﾞｦﾞｲﾞユﾞｳﾟｱﾞﾊﾞﾟカﾞかﾞカ゛か゛カ\u3099', 4, 'ヴガパ??イ゛ユ゛ウ゜ア゛バ゜ガがガがガ'],
	['ABC-DEF　GHI ａＢＣ漢字aBc ｶDEFガABC', 3, 'Abc-def　Ghi Ａｂｃ漢字abc ｶdefガabc'],
	['がざだばぱぱぞヂヅジガザダバパガﾞ', 8, 'がざだばぱぱぞﾁﾞﾂﾞｼﾞｶﾞｻﾞﾀﾞﾊﾞﾊﾟｶﾞﾞ'],
	['ヵヶヴヮヲヰヱワ', 32, '??ヴゎをゐゑわ'],
	['¥\\¢£`~€', 4, '\\\\￠￡｀～？'],
	[
		'あ゛い゛う゛ゝ゛か゛ぱ゛ｳ゛カ゛カﾞヰ゛ヱ゛ワ゛ヲ゛ゝ゛ヽ゛は゜ホ゜',
		36,
		'あ゛い゛ヴゞがぱ゛ヴがが????ゞゞぱぽ',
	],
] as const)('handles mark composition and CP932 best fits for %s', (text, mode, expected) => {
	expect(strConv(vStr(text), vInt(mode), jp)).toEqual(vStr(expected));
});

it('preserves mixed single and double bytes across an odd string boundary', () => {
	const bytes = packed('61624320313221B6DECADF834A835E82A0828182828262');
	expect(strConv(vStr(input), vInt(128), jp)).toEqual(bytes);
	expect(strConv(bytes, vInt(64), vInt(17))).toEqual(vStr(input));
	expect(strConv(packed('81304181004181'), vInt(64), jp)).toEqual(vStr('・A・\0A・'));
	expect(strConv(packed('EEF9FA5481CA'), vInt(64), jp)).toEqual(vStr('￢￢￢'));
	expect(strConv(vStr('￢'), vInt(128), jp)).toEqual(packed('81CA'));
});

it('resolves explicit single-byte LCIDs per call and preserves the legacy environment overload', () => {
	const env = makeEnv({ locale: makeLocale({ ansiCodePage: 1251 }) });
	expect(strConv(packed('A3'), vInt(64), env)).toEqual(vStr('Ј'));
	expect(strConv(packed('A3'), vInt(64), MISSING, env)).toEqual(vStr('Ј'));
	expect(strConv(packed('A3'), vInt(64), vInt(1045), env)).toEqual(vStr('Ł'));
	expect(strConv(packed('A3'), vInt(64), vInt(1033), env)).toEqual(vStr('£'));
	expect(strConv(vStr('ц'), vInt(128), vInt(1049))).toEqual(packed('f6'));
	expect(strConv(vStr(input), vInt(0), jp)).toEqual(vStr(input));
	expect(strConv(NULL, vInt(4), jp)).toEqual(NULL);
});

it('rejects mutually exclusive conversions, unsupported LCIDs and incompatible locale flags', () => {
	const error = expect.objectContaining({ number: 5 });
	for (const mode of [-1, 12, 48, 65, 68, 132, 192, 256])
		expect(() => strConv(vStr(input), vInt(mode), jp)).toThrow(error);
	for (const locale of [undefined, vInt(1033), vLng(999999)])
		expect(() => strConv(vStr(input), vInt(4), locale)).toThrow(error);
	expect(() => strConv(vStr(input), vInt(0), vInt(-1))).toThrow(error);
});

it('limits expanded output and checks cancellation throughout mixed-width strings', () => {
	const env = makeEnv({ limits: makeLimits({ maxStringLength: 2 }) });
	expect(strConv(vStr('パ'), vInt(8), jp, env)).toEqual(vStr('ﾊﾟ'));
	expect(strConv(packed('834b834b'), vInt(64), jp, env)).toEqual(vStr('ガガ'));
	expect(() => strConv(vStr('パパ'), vInt(8), jp, env)).toThrow(
		expect.objectContaining({ number: 14 }),
	);
	expect(() => strConv(packed('834b4142'), vInt(64), jp, env)).toThrow(
		expect.objectContaining({ number: 14 }),
	);
	for (const mode of [4, 8, 64, 128]) {
		const charge = vi.fn();
		const poll = vi.fn();
		strConv(vStr('aｶﾞ'.repeat(2048)), vInt(mode), jp, makeEnv({ meter: { charge, poll } }));
		expect(poll.mock.calls.length).toBeGreaterThan(1);
		expect(charge).toHaveBeenCalled();
	}
});
