// Statements Excel's compiler refuses because their target is a member, not a variable, and stores
// it refuses for the type of the value. Each message was read from Excel's own compile error.
import { describe, expect, it } from 'vitest';
import { createInterpreter } from './index';

const CLASS = `Public N As Long
Public S As String
Public V
Public O As Object
Public C As Collection
Public Property Get P() As String
End Property`;
const VARIABLE = "Variable required - can't assign to this expression";

async function run(body: string, more = '', source = CLASS) {
	const out: string[] = [];
	const r = await createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `Sub Main()\nDim d As New K, o As Object, v, n As Long: Set o = d\n${body}\nEnd Sub\n${more}`,
			},
			{ name: 'K', kind: 'class', source },
		],
		session: { debug: { print: (line) => void out.push(line.trim()) } },
	}).run('Main');
	return { out, status: r.status, number: r.error?.number, message: r.error?.description ?? '' };
}

describe('compile errors of member targets', () => {
	it.each([
		['Mid(d.S, 1) = "x"', VARIABLE],
		['Mid(o.S, 1) = "x"', VARIABLE],
		['LSet d.S = "x"', VARIABLE],
		['RSet o.P = "x"', VARIABLE],
		['With d: Mid(.S, 1) = "x": End With', VARIABLE],
		['For d.N = 1 To 2: Next', VARIABLE],
		['For Each d.V In Array(1): Next', VARIABLE],
		['Line Input #1, d.S', VARIABLE],
		['Set o = 5', 'Type mismatch'],
		['Set o = n', 'Type mismatch'],
		['Set d.O = 5', 'Object required'],
		['ReDim d.V(3)', 'Method or data member not found'],
		['ReDim o.V(3)', 'Invalid ReDim'],
		['d.C(1) = 5', 'Wrong number of arguments or invalid property assignment'],
	])('%s', async (body, message) => {
		const r = await run(body);
		expect(r.status).toBe('compile');
		expect(r.message).toContain(message);
	});

	it('refuses a typed scalar for an object parameter, and an own event source', async () => {
		const sub = 'Sub T(x As Object)\nEnd Sub';
		expect((await run('T n', sub)).status).toBe('compile');
		// What only run time knows is error 424.
		expect(await run('T (v)', sub)).toMatchObject({ number: 424 });
		const p = createInterpreter({
			modules: [
				{ name: 'K', kind: 'class', source: 'Public Event E()\nPrivate WithEvents k1 As K' },
			],
		});
		expect(p.diagnostics.map((d) => d.message)).toEqual([
			'Cannot handle events for the object specified',
		]);
	});
});

describe('limits', () => {
	it('ends a Let through a default member that returns its own object', async () => {
		const self =
			'Property Get Self()\nAttribute Self.VB_UserMemId = 0\nSet Self = Me\nEnd Property';
		const r = await run('o.Self = 5', '', self);
		expect(r.status).not.toBe('completed');
		expect(r.number).toBe(28);
	});
	it('lets go of the temporaries of each statement of a long loop', async () => {
		const mk = 'Function Mk() As K\nSet Mk = New K\nEnd Function';
		const r = await run('For n = 1 To 20000: v = Mk().N: Next: Debug.Print n', mk);
		expect(r).toMatchObject({ out: ['20001'], status: 'completed' });
	});
});
