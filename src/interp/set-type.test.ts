// `Set` into a place declared `As Class`: an object of another class is error 13 wherever it goes.
import { expect, it } from 'vitest';
import { createInterpreter } from './program';

const ANIMAL = 'Public Function Speak() As String\nSpeak = "animal"\nEnd Function';
const DOG = `Implements Animal
Private Function Animal_Speak() As String
Animal_Speak = "woof"
End Function
Public Function Speak() As String
Speak = "dog"
End Function`;

async function run(body: string) {
	const out: string[] = [];
	const source = `Type Box
	A As Animal
	C As Collection
End Type
Sub Main()
Dim a As Animal, d As Dog, r(2) As Animal, q() As Animal, b As Box, k As Collection, o As Object
${body}
End Sub`;
	const r = await createInterpreter({
		modules: [
			{ name: 'M', kind: 'standard', source },
			{ name: 'Animal', kind: 'class', source: ANIMAL },
			{ name: 'Dog', kind: 'class', source: DOG },
		],
		session: { debug: { print: (line: string) => void out.push(line) } },
	}).run('Main');
	return { out, error: r.error?.number };
}

it.each(['a', 'r(1)', 'b.A', 'q(0)'])('refuses another class in %s', async (place) => {
	const { error } = await run(
		`ReDim q(1): Set ${place} = New Dog: Set ${place} = Nothing: Set o = New Collection: Set ${place} = o`,
	);
	expect(error).toBe(13);
});

it.each(['k', 'b.C'])('refuses anything but a Collection in %s', async (place) => {
	const { error } = await run(
		`Set o = New Collection: Set ${place} = o: Set ${place} = Nothing: Set o = New Dog: Set ${place} = o`,
	);
	expect(error).toBe(13);
});

it('an element or a field holds the interface it is declared as', async () => {
	const { out, error } = await run(`ReDim q(1): Set o = New Dog: Set d = o
Set a = o: Set r(1) = o: Set b.A = o: Set q(1) = o: ReDim Preserve q(3)
Debug.Print a.Speak; " "; r(1).Speak; " "; b.A.Speak; " "; q(1).Speak; " "; o.Speak; " "; d.Speak
Dim v: v = r: Set o = v(1): Debug.Print o.Speak; " "; TypeName(r(1))`);
	expect(error).toBeUndefined();
	expect(out).toEqual(['woof woof woof woof dog dog', 'dog Dog']);
});
