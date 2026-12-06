// The conformance runner both executors call: it loads the corpus (cases/*.bas, extra modules and
// the expected results captured from Excel by capture-excel.ps1), runs each case through a
// `CompileVba` and compares output, result, error and End with what Excel did. It is a test
// helper: it reads files with node:fs and is not part of any published entry point.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPlatform } from '../browser/index';
import { MemoryFileSystem } from '../browser/memory';
import type { CompileVba, VbaProgramOptions, VbaSourceModule } from '../exec/contract';
import { hostClass } from '../runtime/host-class';
import { makeLocale } from '../runtime/locale';
import { toStr } from '../runtime/coerce';
import { EMPTY, type Value } from '../runtime/value';

export interface ConformanceExpected {
	readonly output: readonly string[];
	/** `Show(result)` of a Function Main ("Long:42"), else null. */
	readonly result: string | null;
	readonly error: { readonly number: number; readonly description: string } | null;
	/** True when an `End` statement stopped the program. */
	readonly ended: boolean;
}

export interface ConformanceCase {
	readonly name: string;
	/** The case's modules, the harness and the sink module, ready for `CompileVba`. */
	readonly modules: readonly VbaSourceModule[];
	readonly isFunction: boolean;
	/** Undefined until the case has been captured from Excel. */
	readonly expected: ConformanceExpected | undefined;
}

export type ConformanceActual = ConformanceExpected & { readonly diagnostics: readonly string[] };

export interface ConformanceOutcome {
	readonly name: string;
	readonly pass: boolean;
	readonly expected: ConformanceExpected | undefined;
	readonly actual: ConformanceActual;
}

export const CASES_DIR = fileURLToPath(new URL('./cases/', import.meta.url));
const HARNESS = fileURLToPath(new URL('./harness/Harness.bas', import.meta.url));

/** The regional settings of the capture machine (en-US with an ISO short date). */
export const CAPTURE_LOCALE = makeLocale({
	shortDate: 'yyyy-mm-dd',
	dateOrder: 'ymd',
	dateSep: '-',
});

/** The executor-side sink: lines go to the host object `ConformanceOutput`. */
const SINK_SOURCE =
	'Public Sub HarnessSink(ByVal s As String)\r\n    ConformanceOutput.Add s\r\nEnd Sub\r\n';

/** File cases (file_<name>) start in an empty folder of their own, as in Excel's capture. */
const FILES_SOURCE =
	'Public Sub Enter()\r\n    MkDir "\\case"\r\n    ChDir "\\case"\r\nEnd Sub\r\n';
const isFileCase = (name: string): boolean => name.startsWith('file_');

const read = (path: string): string => readFileSync(path, 'utf8').replace(/\r?\n/g, '\r\n');

/** Loads every case of the corpus, or those named. */
export function loadConformanceCases(
	names?: readonly string[],
	dir = CASES_DIR,
): ConformanceCase[] {
	const files = readdirSync(dir);
	const mains = files
		.filter((f) => /^[^.]+\.bas$/.test(f))
		.map((f) => f.slice(0, -4))
		.filter((n) => !names || names.includes(n))
		.sort();
	const harness = read(HARNESS);
	return mains.map((name) => {
		const source = read(join(dir, `${name}.bas`));
		const modules: VbaSourceModule[] = [
			{ name: 'Harness', kind: 'standard', source: harness },
			{ name: 'HarnessOutput', kind: 'standard', source: SINK_SOURCE },
			{ name: 'Conformance', kind: 'standard', source },
		];
		if (isFileCase(name))
			modules.push({ name: 'HarnessFiles', kind: 'standard', source: FILES_SOURCE });
		for (const f of files) {
			const m = /^([^.]+)\.([^.]+)\.(bas|cls)$/.exec(f);
			if (!m || m[1] !== name) continue;
			const kind = m[3] === 'cls' ? 'class' : 'standard';
			modules.push({ name: m[2] as string, kind, source: read(join(dir, f)) });
		}
		const expectedFile = files.includes(`${name}.expected.json`)
			? join(dir, `${name}.expected.json`)
			: undefined;
		const expected = expectedFile
			? (JSON.parse(readFileSync(expectedFile, 'utf8')) as ConformanceExpected)
			: undefined;
		const isFunction = /^\s*(Public\s+)?Function\s+Main\b/im.test(source);
		return { name, modules, isFunction, expected };
	});
}

const makeSink = hostClass<string[]>({
	name: 'ConformanceOutput',
	members: {
		Add: {
			call(lines, args) {
				lines.push(toStr(args[0] ?? EMPTY));
				return EMPTY;
			},
		},
	},
});

/** Options a runner may override per executor (limits, extra session settings). */
export type ConformanceOverrides = Partial<Omit<VbaProgramOptions, 'modules' | 'globals'>>;

/** Runs one case and returns what the executor did, in the expected-result shape. */
export async function runConformanceCase(
	compile: CompileVba,
	c: ConformanceCase,
	overrides: ConformanceOverrides = {},
): Promise<ConformanceActual> {
	const lines: string[] = [];
	const files = isFileCase(c.name) ? browserPlatform({ files: new MemoryFileSystem() }) : undefined;
	const program = compile({
		limits: { maxSteps: 20_000_000, maxMillis: 20_000 },
		...overrides,
		modules: c.modules,
		globals: { ConformanceOutput: makeSink(lines) },
		session: {
			locale: CAPTURE_LOCALE,
			...(files ? { platform: files } : {}),
			...overrides.session,
		},
	});
	const diagnostics = program.diagnostics
		.filter((d) => d.severity === 'error')
		.map((d) => `${d.module} ${d.span.start.line}: ${d.message}`);
	try {
		if (files) {
			const entered = await program.run('HarnessFiles.Enter');
			if (!entered.ok) throw new Error(`${c.name}: could not enter its folder`);
		}
		const run = await program.run('Conformance.Main');
		let result: string | null = null;
		if (run.status === 'completed' && c.isFunction) {
			const shown = await program.run('Harness.Show', [run.value ?? EMPTY]);
			result = shown.ok && shown.value ? toStr(shown.value as Value) : `<Show failed>`;
		}
		const error =
			run.status === 'runtime' && run.error
				? { number: run.error.number, description: run.error.description }
				: !run.ok
					? {
							number: -1,
							description: `${run.status}: ${run.error?.description ?? run.message ?? ''}`,
						}
					: null;
		return { output: lines, result, error, ended: run.status === 'end', diagnostics };
	} finally {
		program.dispose();
	}
}

/** True when the executor's results equal Excel's. */
export function sameOutcome(expected: ConformanceExpected, actual: ConformanceExpected): boolean {
	return (
		JSON.stringify(expected.output) === JSON.stringify(actual.output) &&
		expected.result === actual.result &&
		JSON.stringify(expected.error) === JSON.stringify(actual.error) &&
		expected.ended === actual.ended
	);
}

/** Runs the whole corpus (or the cases named) through an executor. */
export async function runConformance(
	compile: CompileVba,
	options: { readonly names?: readonly string[]; readonly overrides?: ConformanceOverrides } = {},
): Promise<ConformanceOutcome[]> {
	const outcomes: ConformanceOutcome[] = [];
	for (const c of loadConformanceCases(options.names)) {
		const actual = await runConformanceCase(compile, c, options.overrides);
		const pass = c.expected !== undefined && sameOutcome(c.expected, actual);
		outcomes.push({ name: c.name, pass, expected: c.expected, actual });
	}
	return outcomes;
}
