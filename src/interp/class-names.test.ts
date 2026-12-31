// A class of the name of a Public variable or procedure of another module: an expression means the
// variable or procedure, `As Item` and `New Item` the class. What it prints was recorded in Excel.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

it('gives a Public variable or procedure precedence over a class', async () => {
	const lines: string[] = [];
	const interpreter = createInterpreter({
		modules: [
			{
				name: 'M',
				kind: 'standard',
				source: `Option Explicit
Public Base As Double
Public Function Item() As Long
    Item = 3
End Function
Public Sub Main()
    Dim k As New K
    Base = 5
    k.Go
    Debug.Print Base
End Sub`,
			},
			{
				name: 'K',
				kind: 'class',
				source: `Option Explicit
Public Sub Go()
    Dim i As Item
    Dim old As Double
    old = Base
    Base = Base + 1
    Set i = New Item
    i.X = 4
    Debug.Print old, Item, i.X, Item() + 1
End Sub`,
			},
			{ name: 'Base', kind: 'class', source: 'Public X As Long' },
			{ name: 'Item', kind: 'class', source: 'Public X As Long' },
		],
		session: { debug: { print: (line) => void lines.push(line) } },
	});
	expect(interpreter.diagnostics).toEqual([]);
	expect((await interpreter.run('M.Main')).error).toBeUndefined();
	expect(lines).toEqual([' 5             3             4             4 ', ' 6 ']);
});
