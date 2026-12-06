import { createInterpreter } from 'vba-interpreter';
import { tempRef, toStr, vStr } from 'vba-interpreter/runtime';
import { createBook, makeGlobals, rangeObject, sheetObject } from './lib/spreadsheet';

const book = createBook(['Data', 'Summary']);
const [data, summary] = book.sheets;
const output: string[] = [];

const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: [
				'Sub Fill()',
				'    Dim i As Long, total As Double',
				'    For i = 1 To 5',
				'        Cells(i, 1) = i * i',
				'        total = total + Cells(i, 1)',
				'    Next',
				'    Range("A6").Value = total',
				'    Worksheets("Summary").Range("B2") = Range("A6").Offset(-1, 0).Address',
				'    Dim ws As Object',
				'    For Each ws In Worksheets',
				'        Debug.Print ws.Name & ": " & (ws Is ActiveSheet)',
				'    Next',
				'End Sub',
			].join('\r\n'),
		},
		{
			// The document module of the "Data" sheet: `Me` is the sheet.
			name: 'Sheet1',
			kind: 'document',
			source: [
				'Private Sub Worksheet_Change(ByVal Target As Object)',
				'    Debug.Print "Changed " & Me.Name & "!" & Target.Address & " to " & Target',
				'End Sub',
			].join('\r\n'),
		},
	],
	globalObject: makeGlobals(book),
	documentObjects: { Sheet1: sheetObject(data!) },
	session: { debug: { print: (line) => output.push(line) } },
});

const run = await program.run('Fill');
console.log(run.ok, run.error ?? 'no error');
const show = (cells: Map<string, unknown>) =>
	[...cells].map(([k, v]) => `${k}=${toStr(v as never)}`).join(' ');
console.log('Data:', show(data!.cells));
console.log('Summary:', show(summary!.cells));

// The user types into a cell: the host stores it, then fires the sheet's Change event.
data!.cells.set('C3', vStr('hello'));
await program.fireEvent('Sheet1', 'Change', [tempRef(rangeObject(data!, 'C3'))]);
console.log(output);
program.dispose();
