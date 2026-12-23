// The executor contract as the interpreter implements it: running procedures, results, compile
// errors, End and Stop, host objects (globals, the global object, document modules), async hosts
// and the features refused in this environment.
import { describe, expect, it } from 'vitest';
import type { VbaProgramOptions, VbaSourceModule } from '../exec/index';
import { EMPTY, hostClass, toStr, vLng, vStr, type Value } from '../runtime/index';
import { createInterpreter } from './program';

const std = (source: string, name = 'Module1'): VbaSourceModule => ({
	name,
	kind: 'standard',
	source: source.replace(/\r?\n/g, '\r\n'),
});

function program(modules: VbaSourceModule[], options: Partial<VbaProgramOptions> = {}) {
	const printed: string[] = [];
	const p = createInterpreter({
		modules,
		...options,
		session: { debug: { print: (line) => printed.push(line) }, ...options.session },
	});
	return { p, printed };
}

const text = (v: Value | undefined) => (v === undefined ? undefined : toStr(v));

describe.each(['GoTo', 'GoSub'])('On expression %s', (branch) => {
	it.each([
		['32768&', 6],
		['-32769&', 6],
		['32767&', 5],
		['256', 5],
		['-1', 5],
		['0', 'fallback'],
		['1.4', 'first'],
		['1.5', 'second'],
		['3', 'fallback'],
	] as const)('applies the Integer selector rules to %s', async (selector, expected) => {
		const leave = branch === 'GoSub' ? 'Return' : 'Exit Function';
		const { p } = program([
			std(`Function Main() As String
 On ${selector} ${branch} SelectedFirst, SelectedSecond
 If Main = "" Then Main = "fallback"
 Exit Function
SelectedFirst:
 Main = "first"
 ${leave}
SelectedSecond:
 Main = "second"
 ${leave}
End Function`),
		]);
		try {
			const result = await p.run('Main');
			if (typeof expected === 'number')
				expect(result).toMatchObject({ ok: false, error: { number: expected } });
			else expect(result).toMatchObject({ ok: true, value: { v: expected } });
		} finally {
			p.dispose();
		}
	});
});

describe('createInterpreter', () => {
	it.each([
		['AscW(String(2, -128))', 2, 8364],
		['AscW(VBA.Strings.String$(2, True))', 2, 255],
		['IsNull(String(-1, Null))', 11, true],
	])('matches Excel String character coercion for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it.each([
		['String(0, 32768)', 6],
		['String(Null, "x")', 94],
		['String$(0, Null)', 94],
		['String$(-1, Null)', 5],
	])('matches Excel String errors for %s', async (expression, number) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number } });
	});

	// The dollar-suffixed byte slice functions return String; the plain twins return Variant.
	it.each(['LeftB$(Null, 2)', 'VBA.Strings.RightB$(Null, 2)', 'Strings.MidB$(Null, 1, 2)'])(
		'rejects Null in the String-returning byte slice %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: false, error: { number: 94 } });
		},
	);

	it.each([
		['VBA.Strings.LeftB(Null, "bad")', 13],
		['Strings.RightB$(Null, 2147483648#)', 6],
		['MidB(Null, Null, 2)', 94],
		['MidB$("abc", 0, "bad")', 5],
		['MidB("abc", 999, Null)', 94],
	])('preserves native byte slice argument precedence for %s', async (expression, number) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number } });
	});

	it.each(['LeftB', 'RightB', 'MidB'])(
		'propagates Null in the Variant-returning byte slice %s',
		(name) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${name}(Null, 2)\nEnd Function`),
			]);
			return expect(p.run('Main')).resolves.toMatchObject({ ok: true, value: { vt: 1 } });
		},
	);

	it.each([
		['LeftB$("ABCD", 4)', 'AB'],
		['VBA.Strings.RightB$("ABCD", 4)', 'CD'],
		['Strings.MidB$("ABCD", 3, 4)', 'BC'],
		['MidB$("ABCD", 5)', 'CD'],
		['RightB$("ABCD", 0)', ''],
	])('keeps aligned byte slicing for %s', async (expression, expected) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: vStr(expected) });
	});

	// Observed with the repository's capture-excel harness in native Excel 16.0.
	it.each([
		['CDbl("12" & Chr$(0))', 5, 12],
		['CDbl("12" & Chr$(0) & "rest")', 5, 12],
		['CInt("12" & Chr$(0) & "rest")', 2, 12],
		['IsNumeric("&H12" & Chr$(0) & "rest")', 11, true],
		['IsNumeric(Chr$(0) & "12")', 11, false],
		['Len("12" & Chr$(0) & "rest")', 3, 7],
	])('matches Excel numeric NUL handling for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it.each([
		['Constants.vbCrLf', 8, '\r\n'],
		['VBA.cOnStAnTs.vBtAb', 8, '\t'],
		['Constants.vbNullChar', 8, '\0'],
		['VBA.Constants.vbNullString', 8, ''],
		['VBA.Constants.vbObjectError', 3, -2147221504],
	])('resolves standard Constants members for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it('uses qualified Constants in a constant expression', async () => {
		const { p } = program([
			std(`Private Const CustomError As Long = VBA.Constants.vbObjectError + 17
Function Main() As Long
    Main = CustomError
End Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt: 3, v: -2147221487 } });
	});

	it.each(['Constants.vbArray', 'VBA.Constants.Abs(-1)'])(
		'does not fall back to VBA root for %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
		},
	);

	it.each([
		['VBA.Interaction.Choose(1.99999999, "a", "b")', 8, 'b'],
		['iNtErAcTiOn.Switch(False, 1, True, 2)', 2, 2],
		['Interaction.IIf(False, 1, 2)', 2, 2],
		['Interaction.Partition(2, 0, 9, 5)', 8, ' 0: 4'],
	])('resolves qualified Interaction calls for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it('preserves eager evaluation with qualified IIf', async () => {
		const { p } = program([
			std(`Function Main() As Long
    On Error Resume Next
    Dim result As Variant
    result = VBA.Interaction.IIf(True, 1, 1 / 0)
    Main = Err.Number
End Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt: 3, v: 11 } });
	});

	it('does not fall back to the VBA root for a missing Interaction method', async () => {
		const { p } = program([
			std('Function Main() As Variant\n  Main = Interaction.Abs(-1)\nEnd Function'),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
	});

	it.each([
		['VBA.Information.IsArray(Array(1, 2))', 11, true],
		['iNfOrMaTiOn.TypeName(Null)', 8, 'Null'],
		['Information.VarType(Array(1, 2))', 3, 8204],
		['VBA.Information.RGB(1, 2, 3)', 3, 197121],
		['Information.QBColor(0)', 3, 0],
	])('resolves VBA Information members for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it('observes a missing Optional Variant through Information', async () => {
		const { p } = program([
			std(`Function MissingArg(Optional arg As Variant) As Boolean
    MissingArg = VBA.Information.IsMissing(arg)
End Function
Function Main() As Boolean
    Main = MissingArg() And Not MissingArg(Empty)
End Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt: 11, v: true } });
	});

	it.each(['Information.Array(1)', 'Information.Abs(-1)', 'VBA.Information.MsgBox(1)'])(
		'does not claim unimplemented or nonstandard Information member %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
		},
	);

	it.each([
		['VBA.DateTime.Year(VBA.DateTime.DateSerial(2026, 1, 2))', 2, 2026],
		['dAtEtImE.Day(DateSerial(2026, 1, 2))', 2, 2],
		['VBA.Conversion.Hex$(255)', 8, 'FF'],
		['Conversion.Fix(-1.75)', 5, -1],
	])('resolves VBA DateTime and Conversion members for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it.each([
		['VBA.Math.Sqr(81)', 5, 9],
		['mAtH.Sgn(-8)', 2, -1],
		['VBA.Math.Round(2.5)', 5, 2],
		['VBA.Financial.Pmt(0, 5, 250)', 5, -50],
		['fInAnCiAl.SLN(1000, 100, 3)', 5, 300],
	])('resolves VBA Math and Financial members for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it.each(['VBA.Math.Fix(-1)', 'VBA.Financial.Abs(-1)', 'Math.Pmt(0, 5, 250)'])(
		'rejects an unrelated member through a numeric module: %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
		},
	);

	it('keeps qualified Rnd in the same VBA session as unqualified Rnd', async () => {
		const { p } = program([
			std(`Function Main() As Boolean
    Dim seeded As Single
    seeded = VBA.Math.Rnd(-1)
    VBA.Math.Randomize 42
    seeded = Math.Rnd()
    Main = (Rnd(0) = seeded)
End Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt: 11, v: true } });
	});

	it.each(['VBA.DateTime.MonthName(1)', 'VBA.Conversion.Abs(-1)', 'VBA.DateTime.IMEStatus'])(
		'refuses unimplemented or cross-module library member %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
		},
	);

	it.each([
		['VBA.Strings.Chr$(65)', 'A'],
		['vBa.sTrInGs.lEfT$("abc", Length:=2)', 'ab'],
		['Strings.Trim$(" ab ")', 'ab'],
		['VBA.Strings.MonthName(1, True)', 'Jan'],
	])('resolves the standard Strings module for %s', async (expression, expected) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: vStr(expected) });
	});

	it('does not expose other library modules through Strings', async () => {
		const { p } = program([
			std('Function Main() As Variant\n  Main = VBA.Strings.Val("10")\nEnd Function'),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
	});

	it('keeps Strings as a compile-time qualifier, not a runtime object', async () => {
		const { p } = program([
			std('Function Main() As Object\n  Set Main = VBA.Strings\nEnd Function'),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number: 424 } });
	});

	it('derives the String twin through the Strings namespace', async () => {
		const { p } = program([
			std('Function Main() As Variant\n  Main = VBA.Strings.Left$(Null, 2)\nEnd Function'),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number: 94 } });
	});

	it.each(['Left$(Null, 2)', 'VBA.Left$(Null, 2)'])(
		'raises Invalid use of Null for the String-returning %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: false, error: { number: 94 } });
		},
	);

	it.each(['Left(Null, 2)', 'VBA.Left(Null, 2)'])(
		'returns Null from the Variant-returning %s',
		async (expression) => {
			const { p } = program([
				std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
			]);
			expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt: 1 } });
		},
	);

	it('runs a Sub and prints through the session', async () => {
		const { p, printed } = program([std('Sub Hello()\n  Debug.Print "a"; 1 + 2\nEnd Sub\n')]);
		const r = await p.run('Hello');
		expect(r.ok).toBe(true);
		expect(printed).toEqual(['a 3 ']);
		expect(r.steps).toBeGreaterThan(0);
	});

	it('returns a Function result and passes arguments ByVal', async () => {
		const { p } = program([
			std('Function Twice(n As Long) As Long\n  n = n * 2\n  Twice = n\nEnd Function\n'),
		]);
		const r = await p.run('Module1.Twice', [vLng(21)]);
		expect(r).toMatchObject({ ok: true, value: { vt: 3, v: 42 } });
	});

	it.each([
		['Second(CDate(0.5 / 86400#))', 2, 1],
		['Second(CDate(10.5 / 86400#))', 2, 10],
		['Second(CDate(45000 + 0.5 / 86400#))', 2, 0],
		['Day(CDate(-1.99999999#))', 2, 30],
		['Day(CDate(0.99999999#))', 2, 31],
		['Day(CDate(2958464.99999999#))', 2, 30],
		['Second(CDate(2958465.99999999#))', 2, 59],
		['CStr(CDate(2958465.9#))', 8, '12/31/9999 9:35:59 PM'],
	])('matches Excel for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it.each([
		['Int(CCur("-922337203685477.5808"))'],
		['Round(CCur("-922337203685477.5808"), 3)'],
		['Round(CCur("922337203685477.5807"), 3)'],
	])('raises VBA overflow for %s', async (expression) => {
		const { p } = program([
			std(`Function Main() As Currency\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number: 6 } });
	});

	it.each([
		['Fix(CCur("-922337203685477.5808"))', -9_223_372_036_854_770_000n],
		['Int(CCur("922337203685477.5807"))', 9_223_372_036_854_770_000n],
		['Round(CCur("922337203685477.5807"), 2)', 9_223_372_036_854_775_800n],
		['Round(CCur("-922337203685477.5808"), 4)', -9_223_372_036_854_775_808n],
	])('keeps the exact in-range Currency result for %s', async (expression, v) => {
		const { p } = program([
			std(`Function Main() As Currency\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt: 6, v } });
	});

	it.each([
		['CDate(-657434.5#)', 7, -657_434.5],
		['CDate("1/1/100 12:00:00 PM")', 7, -657_434.5],
		['DateAdd("h", 12, CDate(-657434#))', 7, -657_434.5],
		['CDate(-657434#) - 0.5', 7, -657_434.5],
		['DateValue(CDate(-657434.5#))', 7, -657_434],
		['Day(CDate(-657434.999999#))', 2, 2],
		['IsDate("1/1/100 12:00:00 PM")', 11, true],
	])('preserves times on the earliest Date for %s', async (expression, vt, v) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, value: { vt, v } });
	});

	it.each([
		['CDate(-657435#)', 6],
		['Hour(-657435#)', 13],
		['DateAdd("h", -1, CDate(-657434#))', 5],
	])('still rejects dates before year 100 for %s', async (expression, number) => {
		const { p } = program([
			std(`Function Main() As Variant\n  Main = ${expression}\nEnd Function`),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number } });
	});

	it('reports an unhandled error with its line', async () => {
		const { p } = program([std('Sub Main()\n  Dim x As Long\n  x = 1 / 0\nEnd Sub\n')]);
		const r = await p.run('Main');
		expect(r.ok).toBe(false);
		expect(r.error).toMatchObject({
			number: 11,
			description: 'Division by zero',
			module: 'Module1',
			line: 3,
		});
	});

	it('lists procedures and refuses to run a project with compile errors', async () => {
		const { p } = program([std('Option Explicit\nSub Main()\n  y = 1\nEnd Sub\n')]);
		expect(p.procedures().map((x) => x.name)).toEqual(['Main']);
		expect(p.diagnostics[0]?.message).toContain('Variable not defined');
		const r = await p.run('Main');
		expect(r.ok).toBe(false);
		expect(r.error?.description).toContain('Compile error');
	});

	it('stops at End and resets module variables', async () => {
		const { p } = program([
			std(
				'Dim n As Long\nFunction Count() As Long\n  n = n + 1\n  Count = n\nEnd Function\nSub Quit()\n  End\nEnd Sub\n',
			),
		]);
		expect((await p.run('Count')).value).toEqual(vLng(1));
		expect((await p.run('Count')).value).toEqual(vLng(2));
		expect(await p.run('Quit')).toMatchObject({ ok: true, status: 'end' });
		expect((await p.run('Count')).value).toEqual(vLng(1));
	});

	it('halts at Stop', async () => {
		const { p, printed } = program([
			std('Sub Main()\n  Debug.Print 1\n  Stop\n  Debug.Print 2\nEnd Sub\n'),
		]);
		expect(await p.run('Main')).toMatchObject({ ok: true, status: 'stop' });
		expect(printed).toEqual([' 1 ']);
	});

	it('refuses Declare and CreateObject honestly', async () => {
		const { p } = program([
			std(
				'Declare PtrSafe Function GetTickCount Lib "kernel32" () As Long\nFunction A()\n  A = GetTickCount()\nEnd Function\nFunction B()\n  Set B = CreateObject("Outlook.Application")\nEnd Function\n',
			),
		]);
		const a = await p.run('A');
		expect(a.ok).toBe(false);
		expect(a.error?.number).toBe(445);
		const b = await p.run('B');
		expect(b.ok).toBe(false);
		expect(b.error?.number).toBe(429);
	});
});

describe('host objects', () => {
	const cells = new Map<string, Value>();
	const range = hostClass<string>({
		name: 'Range',
		defaultMember: 'Value',
		members: {
			Value: {
				get: (address) => cells.get(address) ?? EMPTY,
				let: (address, _args, v) => void cells.set(address, v),
			},
			Address: { get: (address) => vStr(address) },
		},
	});
	const sheet = hostClass<null>({
		name: 'Worksheet',
		members: {
			Range: { get: (_s, args) => ({ vt: 9, v: range(toStr(args[0] ?? EMPTY)) }) },
			Name: { get: () => vStr('Sheet1') },
		},
	})(null);

	it('resolves global object members unqualified and document module members through Me', async () => {
		cells.clear();
		const { p } = program(
			[
				std('Sub Main()\n  Range("A1") = 5\n  Range("A2").Value = Range("A1") * 2\nEnd Sub\n'),
				{
					name: 'Sheet1',
					kind: 'document',
					source: 'Function Who()\r\n  Who = Me.Name & " " & Name\r\nEnd Function\r\n',
				},
			],
			{ globalObject: sheet, documentObjects: { Sheet1: sheet }, globals: { ActiveSheet: sheet } },
		);
		expect((await p.run('Main')).ok).toBe(true);
		expect(text(cells.get('A2'))).toBe('10');
		expect(text((await p.run('Sheet1.Who')).value)).toBe('Sheet1 Sheet1');
	});

	it('waits for a host that answers with a Promise', async () => {
		const slow = hostClass<null>({
			name: 'Slow',
			members: { Double: { get: async (_s, args) => vLng(Number(toStr(args[0] ?? EMPTY)) * 2) } },
		})(null);
		const { p, printed } = program(
			[
				std(
					'Sub Main()\n  Dim i As Long, t As Long\n  For i = 1 To 3\n    t = t + Slow.Double(i)\n  Next\n  Debug.Print t\nEnd Sub\n',
				),
			],
			{ globals: { Slow: slow } },
		);
		expect((await p.run('Main')).ok).toBe(true);
		expect(printed).toEqual([' 12 ']);
	});

	it('runs a document module event handler with ByRef arguments', async () => {
		const workbook = hostClass<null>({ name: 'Workbook', members: {} })(null);
		const { p } = program(
			[
				{
					name: 'ThisWorkbook',
					kind: 'document',
					source:
						'Private Sub Workbook_BeforeClose(Cancel As Boolean)\r\n  Cancel = True\r\nEnd Sub\r\n',
				},
			],
			{ documentObjects: { ThisWorkbook: workbook } },
		);
		let cancel: Value = { vt: 11, v: false };
		const ref = { get: () => cancel, set: (v: Value) => void (cancel = v) };
		expect((await p.fireEvent('ThisWorkbook', 'BeforeClose', [ref])).ok).toBe(true);
		expect(cancel).toEqual({ vt: 11, v: true });
	});

	// Observed on desktop Excel 16.0.20625: every On Error statement clears Erl to 0, while
	// Err.Clear leaves Erl unchanged.
	it('clears Erl on On Error statements while preserving it on Err.Clear', async () => {
		const { p } = program([
			{
				name: 'M',
				kind: 'standard',
				source: [
					'Function Go() As String',
					'  Dim o As String',
					'  On Error Resume Next',
					'10: Err.Raise 5',
					'  o = "a=" & Erl',
					'20: Err.Clear',
					'  o = o & "|clear=" & Erl',
					'30: On Error Resume Next',
					'  o = o & "|rn=" & Erl',
					'40: Err.Raise 5',
					'  On Error GoTo 0',
					'  o = o & "|g0=" & Erl',
					'  On Error Resume Next',
					'50: Err.Raise 5',
					'  On Error GoTo -1',
					'  o = o & "|gm1=" & Erl',
					'  On Error Resume Next',
					'60: Err.Raise 5',
					'  On Error GoTo H',
					'  o = o & "|gt=" & Erl',
					'  Go = o',
					'  Exit Function',
					'H:',
					'  Go = o & "|H=" & Erl',
					'End Function',
				].join('\r\n'),
			},
		]);
		expect(await p.run('Go')).toMatchObject({
			ok: true,
			value: { vt: 8, v: 'a=10|clear=10|rn=0|g0=0|gm1=0|gt=0' },
		});
	});
});
