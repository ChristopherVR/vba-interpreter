import { describe, it, expect } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import { makeLocale, vStr, vInt, strConv } from '../runtime/index';
import { createInterpreter } from './program';

// Excel 16.0.20625, blank standard module, English installation. For each
// explicit LocaleID, convert the mixed sample below with modes 4,8,16,32,
// then the round-trip example with 128. Capture LenB and each raw AscB value.
const sample = 'abC 12!ｶﾞﾊﾟカタあａｂＣ';
const fixtures = [
	{
		cp: 936,
		ids: [2052, 4, 4100],
		text: 'A简体中文€',
		hex: '41BCF2CCE5D6D0CEC480',
		wide: 'ａｂＣ　１２！？？？？カタあａｂＣ',
		narrow: 'abC 12!??????あabC',
	},
	{
		cp: 950,
		ids: [1028, 3076, 5124],
		text: 'A繁體中文€',
		hex: '41C163C5E9A4A4A4E5A3E1',
		wide: 'ａｂＣ　１２！？？？？？？？ａｂＣ',
		narrow: 'abC 12!???????abC',
	},
	{
		cp: 949,
		ids: [1042, 18],
		text: 'A한글힣€',
		hex: '41C7D1B1DBC652A2E6',
		wide: 'ａｂＣ　１２！？？？？カタあａｂＣ',
		narrow: 'abC 12!??????あabC',
	},
] as const;

describe.each(fixtures)('CP$cp', ({ cp, ids, text, hex, wide, narrow }) => {
	it('matches Excel width and kana restrictions even on an English host', () => {
		for (const id of ids) {
			expect(strConv(vStr(sample), vInt(4), vInt(id))).toEqual(vStr(wide));
			expect(strConv(vStr(sample), vInt(8), vInt(id))).toEqual(vStr(narrow));
			for (const mode of [16, 32])
				expect(() => strConv(vStr(sample), vInt(mode), vInt(id))).toThrow(
					expect.objectContaining({ number: 5 }),
				);
		}
	});

	it('moves the exact Excel bytes through a Byte array and a raw Binary file', async () => {
		const files = new MemoryFileSystem();
		const p = createInterpreter({
			modules: [
				{
					name: 'Test',
					kind: 'standard',
					source: `Option Explicit
Function Main() As String
 Dim data() As Byte
 data = StrConv("${text}", vbFromUnicode, ${ids[0]})
 Open "raw" For Binary As #1
 Put #1, 1, data
 Seek #1, 1
 Main = StrConv(InputB(LOF(1), #1), vbUnicode, ${ids[0]})
 Close #1
End Function`,
				},
			],
			session: { platform: browserPlatform({ files }) },
		});
		expect((await p.run('Main')).value).toEqual(vStr(text));
		expect(files.snapshot()['raw']).toEqual(new Uint8Array(Buffer.from(hex, 'hex')));
	});

	it('reads by characters, advances byte positions and writes the selected page', async () => {
		const files = new MemoryFileSystem({ ansiCodePage: cp, files: { seed: text + '\r\n' } });
		const p = createInterpreter({
			modules: [
				{
					name: 'Test',
					kind: 'standard',
					source: `Option Explicit
Function Main() As String
 Dim a As String, b As String, pos As Long
 Open "seed" For Input As #1
 a=Input$(2, #1)
 pos=Seek(1)
 Line Input #1, b
 Close #1
 Open "out" For Output As #1
 Print #1, a & b;
 Close #1
 Main=CStr(pos) & ":" & StrConv(StrConv(a & b, vbFromUnicode), vbUnicode)
End Function`,
				},
			],
			session: { locale: makeLocale({ ansiCodePage: cp }), platform: browserPlatform({ files }) },
		});
		expect((await p.run('Main')).value).toEqual(vStr('4:' + text));
		expect(files.readText('out')).toBe(text);
		expect(files.snapshot()['out']).toEqual(new Uint8Array(Buffer.from(hex, 'hex')));
	});
});

it('combines Korean initial consonants with a vowel and preserves following compatibility letters', () => {
	expect(strConv(vStr('ㄱㅏㄴㄷㅏ ㅎㅏㄴㄱㅡㄹ'), vInt(4), vInt(1042))).toEqual(
		vStr('가ㄴ다　하ㄴ그ㄹ'),
	);
	expect(strConv(vStr('‘’“”¯'), vInt(4), vInt(1028))).toEqual(vStr('‘’“”￣'));
	expect(strConv(vStr('￥￦＼'), vInt(8), vInt(1042))).toEqual(vStr('￥\\＼'));
});
