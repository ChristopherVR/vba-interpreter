import { describe, expect, it } from 'vitest';
import type { VbaSourceModule } from '../exec/index';
import { parseModule } from '../lang/index';
import { hostClass, vStr, vObj, vInt, type Value } from '../runtime/index';
import { createInterpreter } from './program';

const plain = (source: string, name = 'Plain'): VbaSourceModule => ({
	name,
	kind: 'standard',
	source,
	basic: true,
});

function fixture(modules: VbaSourceModule[], globalObject = false) {
	let defaults = 0;
	let children = 0;
	const writes: Value[] = [];
	const child = hostClass<null>({
		name: 'Section',
		members: { Title: { get: () => vStr('Notes') } },
	})(null);
	const doc = hostClass<null>({
		name: 'Document',
		defaultMember: 'Value',
		members: {
			Value: {
				get: () => {
					defaults++;
					return vStr('default');
				},
				let: (_state, _args, value) => {
					writes.push(value);
				},
			},
			Title: { get: () => vStr('Report') },
			Section: {
				get: async () => {
					children++;
					return vObj(child);
				},
			},
			Caption: {
				let: (_state, _args, value) => {
					writes.push(value);
				},
			},
		},
	})(null);
	const p = createInterpreter({
		modules,
		globals: { ThisComponent: doc },
		...(globalObject ? { globalObject: doc } : {}),
	});
	return { p, doc, writes, defaults: () => defaults, children: () => children };
}

describe('plain Basic module selection', () => {
	it.each([
		'',
		'Option VBASupport 0\n',
		"\ufeffOption VBASupport 0 'plain\r\n",
		'Rem heading\nOption Explicit\n  oPtiOn vBAsuPport 0\n',
	])('preserves procedure and statement coordinates after %j', (header) => {
		const source = header + 'Function Main() As Object\n Main = ThisComponent\nEnd Function';
		const { module, diagnostics } = parseModule(source, { basic: true });
		expect(diagnostics).toEqual([]);
		const proc = module.members.at(-1);
		expect(proc?.span.start.offset).toBe(source.indexOf('Function'));
		if (proc?.kind !== 'ProcedureDeclaration') throw new Error('missing Main');
		expect(proc.body[0]?.span.start.offset).toBe(source.indexOf('Main ='));
		expect(proc.body[0]).toMatchObject({
			kind: 'Assignment',
			assignment: 'Let',
			explicitLet: false,
		});
	});

	it.each([
		'Option VBASupport 1',
		'Option VBASupport',
		'Option VBASupport 00',
		'Option VBASupport 0: Dim a',
		'Option VBASupport 0\nOption VBASupport 0',
		'Dim before As Long\nOption VBASupport 0',
		'Option VBASupport _\n0',
		'#If False Then\nOption VBASupport 1\n#End If',
		'#Const a = True',
	])('rejects unsupported or ambiguous headers %j', async (header) => {
		const { p } = fixture([plain(header + '\nSub Main()\nEnd Sub')]);
		expect(p.diagnostics.length).toBeGreaterThan(0);
		expect((await p.run('Main')).ok).toBe(false);
	});

	it('checks the original source length and bounds repeated header diagnostics', () => {
		const source = '\ufeff' + 'Option VBASupport 0\n'.repeat(200);
		expect(() =>
			parseModule(source, { basic: true, limits: { maxSourceLength: source.length - 1 } }),
		).toThrow();
		const { diagnostics } = parseModule(source, { basic: true, limits: { maxDiagnostics: 2 } });
		expect(diagnostics.map((d) => d.code)).toEqual([
			'invalid-header',
			'invalid-header',
			'too-many-diagnostics',
		]);
	});

	it('does not enable plain Basic from source or alter ordinary VBA', async () => {
		const source = 'Function Main() As Object\n Main = ThisComponent\nEnd Function';
		expect(parseModule('Option VBASupport 0\n' + source).diagnostics.length).toBeGreaterThan(0);
		const { p, doc } = fixture([plain(source), { name: 'VBAOnly', kind: 'standard', source }]);
		expect((await p.run('Plain.Main')).value).toEqual(vObj(doc));
		expect(await p.run('VBAOnly.Main')).toMatchObject({ ok: false, error: { number: 91 } });
	});
});

describe('plain Basic scalar assignments', () => {
	it('binds module and local objects, ByRef parameters and function results', async () => {
		const { p, children, defaults } = fixture([
			plain(`Option VBASupport 0
Option Explicit
Dim current As Object
Function DocumentRef() As Object
 DocumentRef = ThisComponent
End Function
Sub GetPart(ByRef part As Object)
 part = current.Section
End Sub
Function Main() As String
 Dim part As Object
 current = DocumentRef()
 If Not current Is Nothing Then GetPart part
 Main = current.Title & ":" & part.Title
End Function`),
		]);
		expect(p.diagnostics).toEqual([]);
		expect((await p.run('Main')).value).toEqual(vStr('Report:Notes'));
		expect(children()).toBe(1);
		expect(defaults()).toBe(0);
	});

	it.each(['Dim tmp As Variant', 'Dim tmp', ''])(
		'stores object and scalar values with %j',
		async (declaration) => {
			const { p, defaults, children } = fixture([
				plain(`Function Forward()
 Forward = ThisComponent
End Function
Function Main()
 ${declaration}
 tmp = Forward()
 Dim title As String
 title = tmp.Title
 tmp = tmp.Section
 title = title & tmp.Title
 tmp = 42
 Main = title & tmp
End Function`),
			]);
			expect(p.diagnostics).toEqual([]);
			expect((await p.run('Main')).value).toEqual(vStr('ReportNotes42'));
			expect(defaults()).toBe(0);
			expect(children()).toBe(1);
		},
	);

	it('resolves implicit variables behind the global object and keeps host writes', async () => {
		const { p, writes, children, defaults } = fixture(
			[
				plain(`Function Main()
 current = ThisComponent
 tmp = current.Section
 Caption = tmp.Title
 Main = tmp.Title
End Function`),
			],
			true,
		);
		expect((await p.run('Main')).value).toEqual(vStr('Notes'));
		expect(defaults()).toBe(0);
		expect(writes).toEqual([vStr('Notes')]);
		expect(children()).toBe(1);
	});

	it('preserves explicit Let, explicit Set and typed scalar coercion', async () => {
		const { p, writes, defaults } = fixture([
			plain(`Dim item As Object
Function Main()
 Dim item As String, x As Object, v As Variant
 Set x = ThisComponent
 Let x = 3
 Let v = x
 item = x
 x = Nothing
 If x Is Nothing Then Main = v & item
End Function`),
		]);
		expect((await p.run('Main')).value).toEqual(vStr('defaultdefault'));
		expect(writes).toEqual([vInt(3)]);
		expect(defaults()).toBe(2);
	});

	it('preserves explicit Let on array elements and ordinary VBA Variant behavior', async () => {
		const source = 'Function Main() As Variant\n Main = ThisComponent\nEnd Function';
		const { p, doc } = fixture([
			plain(
				source +
					'\nFunction ViaArray()\n Dim v(0) As Variant\n Let v(0) = ThisComponent\n ViaArray = v(0)\nEnd Function',
			),
			{ name: 'VBAOnly', kind: 'standard', source },
		]);
		expect((await p.run('Plain.Main')).value).toEqual(vObj(doc));
		expect((await p.run('VBAOnly.Main')).value).toEqual(vStr('default'));
		expect((await p.run('Plain.ViaArray')).value).toEqual(vStr('default'));
	});

	it('preserves a Variant holding Nothing and explicit Let in dynamic scope', async () => {
		const { p } = fixture(
			[
				plain(`Function Main()
 tmp = ThisComponent
 tmp = Nothing
 If tmp Is Nothing Then Let tmp = ThisComponent
 Main = tmp
End Function`),
			],
			true,
		);
		expect((await p.run('Main')).value).toEqual(vStr('default'));
	});

	it('rejects a scalar assigned to an Object', async () => {
		const { p } = fixture([plain('Sub Main()\n Dim x As Object\n x = 1\nEnd Sub')]);
		expect(await p.run('Main')).toMatchObject({ ok: false, error: { number: 424 } });
	});

	it('still enforces Option Explicit', async () => {
		const { p } = fixture([plain('Option Explicit\nSub Main()\n tmp = ThisComponent\nEnd Sub')]);
		expect(await p.run('Main')).toMatchObject({ ok: false, status: 'compile' });
	});
});
