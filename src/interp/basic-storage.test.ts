import { describe, expect, it } from 'vitest';
import { hostClass, vStr, vObj } from '../runtime/index';
import { createInterpreter } from './program';

function program(source: string, basic = true, global = false) {
	const child = hostClass<null>({
		name: 'Child',
		members: { Title: { get: () => vStr('child') } },
	})(null);
	const parent = hostClass<null>({
		name: 'Parent',
		defaultMember: 'Value',
		members: {
			Title: { get: () => vStr('parent') },
			Value: { get: () => vStr('default') },
			Child: { get: async () => vObj(child) },
		},
	})(null);
	return createInterpreter({
		modules: [{ name: 'Test', kind: 'standard', source, basic }],
		globals: { Doc: parent },
		...(global ? { globalObject: parent } : {}),
	});
}

describe('plain Basic aggregate assignments', () => {
	it.each([
		'Dim items(1) As Object',
		'Dim items(1) As Variant',
		'Dim items(1)',
		'Dim items: items = Array(Empty,Empty)',
		'Dim items() As Object: ReDim items(1)',
	])('binds and replaces objects in %s', async (declaration) => {
		const p = program(`Function Main()
 ${declaration}
 items(0) = Doc
 items(1) = items(0).Child
 Main = items(0).Title & items(1).Title
 items(0) = Nothing
 If Not items(0) Is Nothing Then Main = "wrong"
End Function`);
		expect(p.diagnostics).toEqual([]);
		expect((await p.run('Main')).value).toEqual(vStr('parentchild'));
	});

	it('binds unqualified local array elements behind a global object', async () => {
		const p = program(
			`Function Main()
 items = Array(Empty)
 items(0) = Doc
 Main = items(0).Title
End Function`,
			true,
			true,
		);
		expect((await p.run('Main')).value).toEqual(vStr('parent'));
	});

	it('uses field types for records and With blocks', async () => {
		const p = program(`Type Pair
 Holder As Object
 Detail As Variant
 Label As String
End Type
Function Main()
 Dim entries(1) As Pair
 entries(1).Holder = Doc
 With entries(1)
  .Detail = .Holder.Child
  .Label = Doc
  Main = .Holder.Title & .Detail.Title & .Label
 End With
End Function`);
		expect(p.diagnostics).toEqual([]);
		expect((await p.run('Main')).value).toEqual(vStr('parentchilddefault'));
	});

	it.each([true, false])('keeps typed scalar array conversion in basic=%s', async (basic) => {
		const p = program(
			'Function Main()\n Dim a(1) As String\n a(1) = Doc\n Main = a(1)\nEnd Function',
			basic,
		);
		expect((await p.run('Main')).value).toEqual(vStr('default'));
	});

	it('keeps VBA Let on bare Variant element assignments', async () => {
		const p = program(
			'Function Main()\n Dim a(1) As Variant\n a(1) = Doc\n Main = a(1)\nEnd Function',
			false,
		);
		expect((await p.run('Main')).value).toEqual(vStr('default'));
	});

	it('checks Object element assignments and array bounds', async () => {
		const p = program(`Function Main()
 Dim items(1) As Object
 On Error Resume Next
 items(0) = 1
 Main = CStr(Err.Number)
 Err.Clear
 items(2) = Doc
 Main = Main & "/" & Err.Number
End Function`);
		expect((await p.run('Main')).value).toEqual(vStr('424/9'));
	});
});
