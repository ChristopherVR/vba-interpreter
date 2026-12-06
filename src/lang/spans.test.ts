// Every statement's span covers its source text from its first token to its last, and every node's
// span covers its children. The check runs over the conformance corpus, the parser fixtures and a
// generated set with every statement kind ending in every operand form.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseModule, tokenize } from './parse';
import type { Token } from './tokens';
import { type AnyNode, forEachChild } from './walk';

/** The properties whose arrays hold statements (or, for `members`, module-level statements). */
const STATEMENT_LISTS = new Set(['body', 'elseBody', 'members']);

/** Tokens that may end a statement: the next token after its span is one of them. */
function isTerminator(token: Token | undefined): boolean {
	if (!token) return true;
	if (token.kind === 'newline' || token.kind === 'eof') return true;
	if (token.kind === 'punct') return token.value === ':';
	return token.kind === 'word' && token.lower === 'else';
}

/** Tokens a statement may follow on its line: a line end, `:`, `Then`, `Else` or a label. */
function isStatementStart(token: Token | undefined, labelEnds: ReadonlySet<number>): boolean {
	if (!token || token.kind === 'newline' || labelEnds.has(token.span.end.offset)) return true;
	if (token.kind === 'punct') return token.value === ':';
	return token.kind === 'word' && (token.lower === 'then' || token.lower === 'else');
}

function collect(root: AnyNode): { nodes: AnyNode[]; statements: AnyNode[] } {
	const nodes: AnyNode[] = [];
	const statements: AnyNode[] = [];
	const pending: AnyNode[] = [root];
	for (let node = pending.pop(); node; node = pending.pop()) {
		nodes.push(node);
		for (const [key, value] of Object.entries(node))
			if (STATEMENT_LISTS.has(key) && Array.isArray(value)) statements.push(...value);
		forEachChild(node, (child) => pending.push(child));
	}
	return { nodes, statements };
}

/** Every span problem of `source`, as readable lines (empty when the spans are right). */
function spanProblems(source: string): string[] {
	const { module } = parseModule(source);
	const tokens = tokenize(source).tokens.filter((token) => token.kind !== 'directive');
	const starts = new Map<number, number>();
	const ends = new Map<number, number>();
	tokens.forEach((token, index) => {
		if (!starts.has(token.span.start.offset)) starts.set(token.span.start.offset, index);
		ends.set(token.span.end.offset, index);
	});
	const { nodes, statements } = collect(module);
	const labelEnds = new Set(
		statements.filter((s) => s.kind === 'Label').map((s) => s.span.end.offset),
	);
	const problems: string[] = [];
	const show = (node: AnyNode) =>
		`${node.kind} at ${node.span.start.line}:${node.span.start.column} ` +
		JSON.stringify(source.slice(node.span.start.offset, node.span.end.offset));
	for (const node of nodes)
		forEachChild(node, (child) => {
			if (
				child.span.start.offset < node.span.start.offset ||
				child.span.end.offset > node.span.end.offset
			)
				problems.push(`${show(node)} does not cover ${show(child)}`);
		});
	for (const statement of statements) {
		if (statement.kind === 'InvalidStatement') continue;
		const first = starts.get(statement.span.start.offset);
		const last = ends.get(statement.span.end.offset);
		if (first === undefined || last === undefined) {
			problems.push(`${show(statement)} does not start and end on token edges`);
			continue;
		}
		// A label is followed by the statement it labels, and the inner loop of `Next j, i` by the
		// comma that closes the outer one; anything else ends the statement.
		const next = tokens[last + 1];
		const sharedNext =
			(statement.kind === 'For' || statement.kind === 'ForEach') && next?.text === ',';
		if (statement.kind !== 'Label' && !sharedNext && !isTerminator(next))
			problems.push(`${show(statement)} stops before ${JSON.stringify(tokens[last + 1]?.text)}`);
		if (!isStatementStart(tokens[first - 1], labelEnds))
			problems.push(`${show(statement)} starts after ${JSON.stringify(tokens[first - 1]?.text)}`);
	}
	return problems;
}

function corpus(): { name: string; source: string }[] {
	const folders = ['../conformance/cases/', '../conformance/harness/', './__fixtures__/'];
	return folders.flatMap((folder) => {
		const path = fileURLToPath(new URL(folder, import.meta.url));
		return readdirSync(path)
			.filter((name) => /\.(?:bas|cls|frm)$/.test(name))
			.map((name) => ({ name, source: readFileSync(join(path, name), 'utf8') }));
	});
}

/** Operands a statement can end with: each a different expression form. */
const VALUES = [
	'1',
	'x',
	'x + 1',
	'f(1)',
	'o.p',
	'o!k',
	'"s"',
	'(x)',
	'-x',
	'Not x',
	'a(1, 2).b',
	'#1/2/2000#',
	'x Like "a*"',
	'o Is Nothing',
	'TypeOf o Is Collection',
];
/** Targets a statement can end with: variables, elements, fields, properties. */
const TARGETS = ['x', 'a(1)', 'o.p', 't.f', 'a(i).b', 'o!k'];

/** Statement templates: `$v` is a value operand, `$t` an assignable target. */
const TEMPLATES = [
	'x = $v',
	'Let x = $v',
	'$t = $v',
	'Set o = $v',
	'Call f($v)',
	'Call o.m($v)',
	'f $v',
	'f 1, $v',
	'o.m $v',
	'o.m x:=$v',
	'If c Then x = $v',
	'If c Then x = 1 Else x = $v',
	'If c Then f $v: g $v Else h $v',
	'If $v Then\r\nx = $v\r\nElseIf $v Then\r\nElse\r\nEnd If',
	'Select Case $v\r\nCase $v\r\nCase 1 To $v\r\nCase Is > $v, $v\r\nCase Else\r\nEnd Select',
	'For i = $v To $v\r\nNext',
	'For i = 1 To $v Step $v\r\nNext i',
	'For Each v In $v\r\nNext v',
	'Do While $v\r\nLoop',
	'Do\r\nLoop Until $v',
	'While $v\r\nWend',
	'With $v\r\n.p = $v\r\nEnd With',
	'On $v GoTo L1, L2',
	'On $v GoSub L1',
	'ReDim a($v)',
	'ReDim Preserve a(1 To $v)',
	'ReDim a(1, $v) As Long',
	'Erase a, $t',
	'RaiseEvent E($v)',
	'Mid(s, 1, 2) = $v',
	'Mid$(s, $v) = $v',
	'LSet s = $v',
	'RSet s = $v',
	'Name $v As $v',
	'Error $v',
	'Print #1, $v',
	'Print #1, $v;',
	'Print #1, $v, Spc($v); Tab($v)',
	'Print #$v',
	'Debug.Print $v',
	'Debug.Print $v;',
	'Debug.Print Tab; $v',
	'Write #1, $v',
	'Write #$v',
	'Open $v For Input As #$v',
	'Open $v For Random Access Read Write Lock Read As $v Len = $v',
	'Close',
	'Close #$v',
	'Close #1, #$v',
	'Input #1, $t',
	'Input #$v, x, $t',
	'Line Input #1, $t',
	'Line Input #$v, $t',
	'Get #1, , $t',
	'Get #1, $v, $t',
	'Put #$v, $v, $v',
	'Seek #1, $v',
	'Seek $v, $v',
	'Lock #1',
	'Lock #1, $v',
	'Lock #1, $v To $v',
	'Unlock #1, To $v',
	'Width #1, $v',
	'Width $v, $v',
	'Dim d As Long',
	'Dim d($v) As String * 10',
	'Dim d As New Collection, e',
	'Static s As Long',
	'Const k = $v',
	'Const k As Long = 1, m = $v',
	'GoTo L1',
	'GoSub L2',
	'Return',
	'Exit Sub',
	'Stop',
	'End',
	'On Error GoTo L1',
	'On Error Resume Next',
	'On Error GoTo 0',
	'Resume',
	'Resume Next',
	'Resume L2',
];

/** Every template with every operand form, each in a procedure of its own. */
function generated(): string[] {
	const sources: string[] = [];
	for (const template of TEMPLATES) {
		const forms = new Set<string>();
		for (const [index, value] of VALUES.entries()) {
			// `Name (x)` and `Open (x)` read as a call of a procedure named Name or Open.
			if (value.startsWith('(') && /^(?:Name|Open) \$v/.test(template)) continue;
			const target = TARGETS[index % TARGETS.length] ?? 'x';
			forms.add(template.replaceAll('$v', value).replaceAll('$t', target));
		}
		for (const form of forms)
			sources.push(['Event E(v)', 'Sub T()', form, 'L1:', 'L2: x = 1', 'End Sub', ''].join('\r\n'));
	}
	return sources;
}

describe('statement spans', () => {
	const cases = corpus();
	it('has a corpus', () => expect(cases.length).toBeGreaterThan(250));
	it.each(cases)('$name: each span covers its tokens and its children', ({ source }) => {
		expect(spanProblems(source)).toEqual([]);
	});

	it('every generated statement parses and covers its tokens and children', () => {
		const sources = generated();
		expect(sources.length).toBeGreaterThan(TEMPLATES.length * 5);
		const problems = sources.flatMap((source) => {
			const diagnostics = parseModule(source).diagnostics.map((d) => d.message);
			const found = diagnostics.length ? [`diagnostics ${diagnostics.join('; ')}`] : [];
			return [...found, ...spanProblems(source)].map((line) => `${line}\n  in ${source}`);
		});
		expect(problems).toEqual([]);
	});

	it('the file statements that once stopped early cover their last operand', () => {
		const text = (line: string) => {
			const source = `Sub T()\r\n${line}\r\nEnd Sub\r\n`;
			const procedure = parseModule(source).module.members[0] as unknown as { body: AnyNode[] };
			const span = procedure.body[0]?.span;
			return span ? source.slice(span.start.offset, span.end.offset) : '';
		};
		for (const line of ['Seek #f, pos + 1', 'Line Input #f, lines(i)', 'Width #f, n'])
			expect(text(line)).toBe(line);
	});
});
