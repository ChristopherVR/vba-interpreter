import { expect, it } from 'vitest';
import { MemoryFileSystem, browserPlatform } from '../browser/index';
import {
	JA_JP,
	createSession,
	fileOpen,
	fileInputBytes,
	seek,
	loc,
	makeLimits,
	vInt,
	vLng,
	vStr,
} from '../runtime/index';
import { createInterpreter } from './program';

function fixture(bytes: Uint8Array, source: string) {
	const files = new MemoryFileSystem({ files: { raw: bytes } });
	return createInterpreter({
		modules: [{ name: 'Test', kind: 'standard', source }],
		session: { locale: JA_JP, platform: browserPlatform({ files }) },
	});
}

it('returns raw odd bytes, including NUL, through both forms and a Byte() transfer', async () => {
	const p = fixture(
		Uint8Array.of(0x82, 0xa0, 0, 255, 0),
		`Option Explicit
Function Main() As String
 Dim b() As Byte, data As String
 Open "raw" For Binary As #1
 b = InputB(3,#1)
 data = b
 Main = Hex(AscB(data)) & ":" & Hex(AscB(MidB$(data,2))) & ":" & LenB(data) & ":" & AscB(RightB$(data,1))
 Main = Main & ":" & Loc(1) & ":" & Seek(1)
 data = InputB$(2,1)
 Main = Main & ":" & Hex(AscW(data)) & ":" & LenB(data)
 Close #1
End Function`,
	);
	expect(await p.run('Main')).toMatchObject({
		status: 'completed',
		value: vStr('82:A0:3:0:3:4:FF:2'),
	});
});

it('reads UTF-16LE payloads without decoding a BOM or converting surrogate pairs', async () => {
	const text = '\ufeffA\0あ🍏';
	const bytes = new Uint8Array(Buffer.from(text, 'utf16le'));
	const p = fixture(
		bytes,
		`Function Main() As String
 Open "raw" For Input As #1
 Main = InputB$(LOF(1), #1)
 Close #1
End Function`,
	);
	expect(await p.run('Main')).toMatchObject({ status: 'completed', value: vStr(text) });
});

it('preserves the final unmatched byte at the result boundary', async () => {
	const p = fixture(
		Uint8Array.of(0, 0, 255),
		`Function Main() As String
 Open "raw" For Binary As #1
 Main=InputB(3, #1)
 Close #1
End Function`,
	);
	expect((await p.run('Main')).value).toEqual({ vt: 8, v: '\0', tailByte: 255 });
});

it('mixes character and raw byte counts and leaves the cursor unchanged on short reads', async () => {
	const p = fixture(
		Uint8Array.of(0x82, 0xa0, 0x82, 0xa0, 0x41),
		`Function Main() As String
 Dim b As String, n As Long
 Open "raw" For Input As #1
 Main=Input$(1,#1)
 b=InputB(2,#1)
 Main=Main & StrConv(b,vbUnicode)
 On Error Resume Next
 b=InputB$(2,#1)
 n=Err.Number
 On Error GoTo 0
 Main=Main & ":" & n & ":" & Seek(1) & ":" & Input(1,#1)
 Close #1
End Function`,
	);
	expect(await p.run('Main')).toMatchObject({ status: 'completed', value: vStr('ああ:62:5:A') });
});

it('enforces file modes, open handles and negative counts', async () => {
	const s = createSession({ platform: browserPlatform({ files: new MemoryFileSystem() }) });
	const error = (number: number) => expect.objectContaining({ number });
	expect(() => fileInputBytes(s, 1, 1)).toThrow(error(52));
	await fileOpen(s, vStr('out'), 'Output', null, vInt(1));
	await fileOpen(s, vStr('bin'), 'Binary', 'Write', vInt(2));
	await fileOpen(s, vStr('empty'), 'Binary', null, vInt(3));
	expect(() => fileInputBytes(s, 1, 1)).toThrow(error(54));
	expect(() => fileInputBytes(s, 1, 2)).toThrow(error(54));
	expect(() => fileInputBytes(s, -1, 3)).toThrow(error(5));
	expect(() => fileInputBytes(s, 1, 3)).toThrow(error(62));
});

it('checks the rounded-up String limit and polls before advancing the cursor', async () => {
	const bytes = Uint8Array.of(0, 0, 0, 0, 1);
	const platform = browserPlatform({
		files: new MemoryFileSystem({ files: { raw: bytes, long: new Uint8Array(16384) } }),
	});
	const s = createSession({ platform, limits: makeLimits({ maxStringLength: 2 }) });
	await fileOpen(s, vStr('raw'), 'Binary', null, vInt(1));
	expect(() => fileInputBytes(s, 5, 1)).toThrow(expect.objectContaining({ number: 14 }));
	expect(seek(s, vInt(1))).toEqual(vLng(1));
	expect(fileInputBytes(s, 4, 1)).toEqual(vStr('\0\0'));
	let active = false;
	const metered = createSession({
		platform,
		meter: {
			charge() {},
			poll() {
				if (active) throw new Error('cancel');
			},
		},
	});
	await fileOpen(metered, vStr('long'), 'Binary', null, vInt(1));
	active = true;
	expect(() => fileInputBytes(metered, 16384, 1)).toThrow('cancel');
	expect(seek(metered, vInt(1))).toEqual(vLng(1));
	expect(loc(metered, vInt(1))).toEqual(vLng(0));
});
