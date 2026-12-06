import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseOk } from './__fixtures__/helpers';
import { listProcedures } from './macros/procedures';
import { parseModule } from './parse';

const folder = fileURLToPath(new URL('./__fixtures__/', import.meta.url));
const files = readdirSync(folder).filter((name) => /\.(?:bas|cls|frm)$/.test(name));
const read = (name: string) => readFileSync(join(folder, name), 'utf8');

describe('realistic modules', () => {
	it('has fixtures', () => expect(files.length).toBeGreaterThanOrEqual(7));
	for (const name of files) {
		it(`parses ${name} with no diagnostics, with LF and CRLF line ends`, () => {
			const source = read(name).replace(/\r\n/g, '\n');
			const module = parseOk(source);
			expect(module.members.length).toBeGreaterThan(0);
			const crlf = parseModule(source.replace(/\n/g, '\r\n'));
			expect(crlf.diagnostics).toEqual([]);
			expect(crlf.module.members.map((m) => m.kind)).toEqual(module.members.map((m) => m.kind));
		});
	}
	it('reads the procedures and kinds of each fixture', () => {
		const summary = (name: string) => {
			const module = parseModule(read(name)).module;
			return {
				kind: module.moduleKind,
				name: module.name,
				procedures: listProcedures(module).map((p) => p.name),
			};
		};
		expect(summary('ReportBuilder.bas')).toEqual({
			kind: 'standard',
			name: 'ReportBuilder',
			procedures: ['BuildReport', 'Grade', 'JoinRange', 'CountdownDemo'],
		});
		expect(summary('Counter.cls')).toMatchObject({ kind: 'class', name: 'Counter' });
		expect(summary('ThisWorkbook.cls')).toMatchObject({ kind: 'document' });
		expect(summary('UserForm1.frm')).toMatchObject({
			kind: 'form',
			procedures: ['UserForm_Initialize', 'cmdOK_Click', 'cmdCancel_Click'],
		});
		expect(summary('FileTools.bas').procedures).toEqual([
			'ReadLines',
			'WriteReport',
			'AppendLog',
			'LegacyStyle',
			'Retry',
			'RenameIt',
		]);
	});
	it('finds the code that runs without a click', () => {
		const auto = (name: string) =>
			listProcedures(read(name))
				.filter((p) => p.autoExec)
				.map((p) => `${p.name}:${p.autoExec?.kind}`);
		expect(auto('ThisWorkbook.cls')).toEqual([
			'Workbook_Open:document-event',
			'Workbook_BeforeClose:document-event',
			'App_WorkbookOpen:withevents-handler',
		]);
		expect(auto('WordMacros.bas')).toEqual(['AutoOpen:auto-macro']);
		expect(auto('ReportBuilder.bas')).toEqual([]);
	});
	it('keeps the shared Next of nested loops', () => {
		const module = parseModule(read('WordMacros.bas')).module;
		const procedure = module.members.find(
			(m) => m.kind === 'ProcedureDeclaration' && m.name.name === 'TableFromArray',
		);
		if (procedure?.kind !== 'ProcedureDeclaration') throw new Error();
		expect(procedure.body.filter((s) => s.kind === 'For')).toMatchObject([
			{ sharedNext: true, body: [{ kind: 'For', sharedNext: false }] },
		]);
	});
});
