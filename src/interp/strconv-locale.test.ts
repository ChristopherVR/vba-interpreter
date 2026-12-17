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

it.each([1043, 2067])('uses Windows-1252 for Dutch LocaleID %i only on that call', async (id) => {
	const p = createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `Option Explicit
Function Main() As String
 Dim bytes() As Byte
 bytes = StrConv(ChrW(192), vbFromUnicode, LocaleID:=${id})
 Main = CStr(bytes(0)) & ":" & AscW(StrConv(bytes, vbUnicode, ${id}))
 Main = Main & ":" & AscW(StrConv(bytes, vbUnicode)) & ":" & AscW(Chr(192))
End Function
Function Invalid() As String
 On Error Resume Next
 Invalid = StrConv("ABC", vbWide, ${id})
 Invalid = CStr(Err.Number)
End Function`,
			},
		],
		session: { locale: makeLocale({ ansiCodePage: 1251 }) },
	});
	// Byte 0xC0 is U+00C0 in Windows-1252 and U+0410 in the session's Windows-1251.
	expect((await p.run('Main')).value).toEqual(vStr('192:192:1040:1040'));
	expect((await p.run('Invalid')).value).toEqual(vStr('5'));
});
