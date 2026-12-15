import { expect, it } from 'vitest';
import { makeLocale, vStr } from '../runtime/index';
import { createInterpreter } from './program';

it('binds optional StrConv LocaleID without changing the session default or the source bytes', async () => {
	const p = createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `Option Explicit
Function Main() As String
 Dim bytes() As Byte, word As String
 word = "A" & ChrW(&HFF76) & ChrW(&HFF9E)
 bytes = StrConv(word, vbFromUnicode, &H411)
 Main = StrConv(bytes, vbUnicode, 1041) & "|" & VBA.StrConv(word, vbWide Or vbHiragana, LocaleID:=1041)
 Main = Main & "|" & StrConv(ChrB(163), vbUnicode) & StrConv(ChrB(163), vbUnicode, 1045) & Chr(163)
End Function
Function Invalid() As String
 On Error Resume Next
 Invalid = StrConv("ABC", vbNarrow)
 Invalid = CStr(Err.Number)
End Function`,
			},
		],
		session: { locale: makeLocale({ ansiCodePage: 1251 }) },
	});
	expect((await p.run('Main')).value).toEqual(vStr('Aｶﾞ|Ａが|ЈŁЈ'));
	expect((await p.run('Invalid')).value).toEqual(vStr('5'));
});
