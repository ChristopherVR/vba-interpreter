import { describe, expect, it } from 'vitest';
import { createInterpreter, type VbaSourceModule } from '../index';
import * as runtime from '../runtime/index';
import { vInt, vLng, vStr } from '../runtime/index';
import { BASIC_FUNCTIONS, bindProgram, libraryEntry, libraryMember } from '../semantic/index';

const plain = (source: string, name = 'Plain'): VbaSourceModule => ({
	name,
	kind: 'standard',
	basic: true,
	source,
});
const main = (expr: string) =>
	'Option Explicit\nFunction Main()\n Main = ' + expr + '\nEnd Function';

describe('plain Basic color functions', () => {
	it('keeps VBA and plain channels distinct in both directions across module calls', async () => {
		const p = createInterpreter({
			modules: [
				plain(`Option VBASupport 0
Function Native() As Long
 Native = RGB(1,2,3)
End Function
Function Mixed()
 Mixed = Native() & "," & Office.Composed() & "," & Native()
End Function`),
				{
					name: 'Office',
					kind: 'standard',
					source: `Function Composed() As Long
 Composed = RGB(1,2,3)
End Function
Function Probe()
 Probe = Composed() & "," & Plain.Native() & "," & Composed()
End Function`,
				},
			],
		});
		expect(await p.run('Mixed')).toMatchObject({ value: vStr('66051,197121,66051') });
		expect(await p.run('Probe')).toMatchObject({ value: vStr('197121,66051,197121') });
	});

	it.each([
		'RGB(1,2,3) & "," & VBA.RGB(1,2,3) & "," & VBA.Information.RGB(1,2,3)',
		'VBA.RGB(1,2,3) & "," & RGB(1,2,3) & "," & VBA.Information.RGB(1,2,3)',
	])('caches qualified and plain calls independently in %s', async (expr) => {
		const p = createInterpreter({ modules: [plain(main(expr))] });
		expect(await p.run('Main')).toMatchObject({
			value: vStr(expr.startsWith('VBA') ? '197121,66051,197121' : '66051,197121,197121'),
		});
	});

	it.each([
		['RGB(0,0,0)', vLng(0)],
		['RGB(255,255,255)', vLng(0xffffff)],
		['RGB(128,0,200)', vLng(0x8000c8)],
		['RGB(Blue:=3, Red:=1, Green:=2)', vLng(0x010203)],
		['Red(ColorNumber:=RGB(128,0,200))', vInt(128)],
		['Green(Color:=RGB(3,255,2))', vInt(255)],
		['bLuE(CoLoR:=RGB(128,0,200))', vInt(200)],
		['Red(&H00010203)', vInt(1)],
		['Green(&H00010203)', vInt(2)],
		['Blue(&H00010203)', vInt(3)],
	] as const)('returns the documented type and channel order for %s', async (expr, value) => {
		const p = createInterpreter({ modules: [plain(main(expr))] });
		expect(await p.run('Main')).toMatchObject({ value });
	});

	it('preserves declaration precedence in plain Basic', async () => {
		const p = createInterpreter({
			modules: [
				plain(`Function RGB(r,g,b)
 RGB=42
End Function
Function Main()
 Dim Red As Long
 Red=5
 Main=Red+RGB(1,2,3)
End Function`),
			],
		});
		expect(await p.run('Main')).toMatchObject({ value: vLng(47) });
	});

	it('keeps color component functions out of VBA and qualified Basic lookups', async () => {
		for (const component of ['Red', 'Green', 'Blue']) {
			const modules: VbaSourceModule[] = [
				{ name: 'Office', kind: 'standard', source: main(component + '(1)') },
				plain(main('VBA.' + component + '(1)')),
			];
			for (const m of modules)
				expect(await createInterpreter({ modules: [m] }).run('Main')).toMatchObject({ ok: false });
		}
	});

	it.each(['RGB(-1,0,0)', 'RGB(0,256,0)', 'RGB(0,0,300)'])(
		'rejects unsupported Basic channel ranges in %s',
		async (expr) => {
			const p = createInterpreter({ modules: [plain(main(expr))] });
			expect(await p.run('Main')).toMatchObject({ status: 'runtime', error: { number: 5 } });
			expect(runtime.rgb(vInt(300), vInt(1), vInt(2))).toEqual(vLng(0x0201ff));
		},
	);

	it('binds the correct runtime exports and leaves the VBA catalogue unchanged', () => {
		const p = bindProgram([
			plain(
				main(
					'RGB(Red(1),Green(1),Blue(1)) + VBA.RGB(1,2,3)' +
						' + InStr("Ab","a") + StrComp(Replace("a","a","b"),"B",0)' +
						' & IsArray(DimArray(CInt("1"))) & CDateToIso(DateSerial(24,2,1)) & CDateFromIso("20240201")',
				),
			),
		]);
		const entries = p.module('Plain')?.procedures[0]?.facts.library;
		expect([...(entries ?? [])].map((e) => e.runtime).sort()).toEqual([
			'basicBlue',
			'basicCDateFromIso',
			'basicCDateToIso',
			'basicCInt',
			'basicDateSerial',
			'basicDimArray',
			'basicGreen',
			'basicInStr',
			'basicRed',
			'basicReplace',
			'basicRgb',
			'basicStrComp',
			'isArray',
			'rgb',
		]);
		expect(libraryEntry('RGB')).toMatchObject({ runtime: 'rgb' });
		expect(libraryMember('Information', 'RGB')).toMatchObject({ runtime: 'rgb' });
		expect(libraryEntry('Red')).toBeUndefined();
		for (const entry of BASIC_FUNCTIONS) {
			expect(entries?.has(entry)).toBe(true);
			expect(typeof runtime[entry.runtime as keyof typeof runtime]).toBe('function');
		}
	});
});
