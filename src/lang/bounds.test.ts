// Resource bounds on hostile source: each case is generated, sized so that unbounded recursion
// would overflow the stack or a quadratic scan would take far longer than the time allowed, and
// checks that the front end answers with a diagnostic or a typed error instead.
import { describe, expect, it } from 'vitest';
import type { AnyNode } from './walk';
import { forEachChild } from './walk';
import { tokenizeForHighlight } from './highlight';
import { VbaLangLimitError } from './limits';
import { parseExpression, parseModule, tokenize } from './parse';

const timed = <T>(run: () => T, ms = 3000): T => {
	const start = performance.now();
	const result = run();
	expect(performance.now() - start).toBeLessThan(ms);
	return result;
};

/** The depth of a tree, walked without recursion. */
function depth(root: AnyNode): number {
	let deepest = 0;
	const stack: [AnyNode, number][] = [[root, 1]];
	while (stack.length) {
		const [node, level] = stack.pop() as [AnyNode, number];
		deepest = Math.max(deepest, level);
		forEachChild(node, (child) => stack.push([child, level + 1]));
	}
	return deepest;
}

const procedure = (lines: string) => `Sub T()\n${lines}\nEnd Sub\n`;
const codes = (diagnostics: readonly { code: string }[]) => [
	...new Set(diagnostics.map((d) => d.code)),
];

describe('nesting bounds', () => {
	it('refuses deeply nested parentheses with "Expression too complex"', () => {
		const n = 100_000;
		const result = timed(() =>
			parseModule(procedure(`x = ${'('.repeat(n)}1${')'.repeat(n)}\ny = 2`)),
		);
		expect(codes(result.diagnostics)).toEqual(['line-too-long', 'too-complex']);
		expect(result.module.members[0]).toMatchObject({
			body: [{ kind: 'InvalidStatement' }, { kind: 'Assignment' }],
		});
	});
	it('refuses long chains of unary operators, calls and members', () => {
		for (const text of [
			'-'.repeat(100_000) + '1',
			'Not '.repeat(50_000) + 'x',
			'f('.repeat(50_000) + ')'.repeat(50_000),
			'a' + '.b'.repeat(100_000),
			'a' + '(1)'.repeat(100_000),
		]) {
			const result = timed(() => parseModule(procedure(`x = ${text}`)));
			expect(codes(result.diagnostics), text.slice(0, 10)).toContain('too-complex');
		}
		// Outside a file-number argument, each `##` is an empty date literal: one diagnostic each,
		// in linear time.
		const hashes = timed(() => parseModule(procedure(`x = ${'#'.repeat(100_000)}1`)));
		expect(codes(hashes.diagnostics)).toContain('invalid-date');
	});
	it('bounds the depth of left-associative operator chains', () => {
		const result = timed(() => parseModule(procedure(`x = 1${' & 1'.repeat(200_000)}`)));
		expect(codes(result.diagnostics)).toEqual(['line-too-long', 'too-complex']);
		const ok = parseModule(procedure(`x = 1${' & 1'.repeat(200)}`));
		expect(ok.diagnostics).toEqual([]);
		expect(depth(ok.module)).toBeLessThan(260);
	});
	it('refuses deeply nested blocks and single-line Ifs', () => {
		const blocks = 20_000;
		const nested = timed(() =>
			parseModule(procedure('If x Then\n'.repeat(blocks) + 'End If\n'.repeat(blocks))),
		);
		expect(codes(nested.diagnostics)).toContain('too-complex');
		const single = timed(() => parseModule(procedure(`${'If x Then '.repeat(50_000)}y = 1`)));
		expect(codes(single.diagnostics)).toContain('too-complex');
		const loops = timed(() =>
			parseModule(procedure('Do\n'.repeat(blocks) + 'Loop\n'.repeat(blocks))),
		);
		expect(codes(loops.diagnostics)).toContain('too-complex');
	});
	it('bounds every tree it returns', () => {
		for (const source of [
			`x = ${'('.repeat(300)}1${')'.repeat(300)}`,
			`x = a${'.b'.repeat(400)}`,
			'If x Then\n'.repeat(300) + 'End If\n'.repeat(300),
		]) {
			const result = parseModule(procedure(source));
			expect(depth(result.module)).toBeLessThan(1000);
		}
	});
	it('refuses deep conditional compilation expressions', () => {
		const result = timed(() =>
			parseModule(`#If ${'('.repeat(50_000)}1${')'.repeat(50_000)} Then\n#End If`),
		);
		expect(codes(result.diagnostics)).toContain('too-complex');
		expect(
			codes(parseExpression('('.repeat(10_000) + '1' + ')'.repeat(10_000)).diagnostics),
		).toEqual(['too-complex']);
	});
});

describe('scanning bounds', () => {
	it('handles a giant run of line continuations in linear time', () => {
		const result = timed(() => parseModule(procedure(`x = 1${' + _\n 1'.repeat(200_000)}`)));
		expect(codes(result.diagnostics)).toEqual(['too-many-line-continuations', 'too-complex']);
		const continuations = timed(() => tokenize(`x = 1${' _\n'.repeat(300_000)}`));
		expect(continuations.trivia).toHaveLength(300_000);
	});
	it('does not rescan the line for each unclosed #, [ or "', () => {
		for (const unit of ['#1 ', '[a ', '#Jan ', '_x ', '"']) {
			const line = unit.repeat(Math.floor(300_000 / unit.length));
			timed(() => tokenize(line));
			timed(() => tokenizeForHighlight(line));
		}
	});
	it('reads huge number literals without big-integer work', () => {
		const result = timed(() => tokenize('1'.repeat(1_000_000) + '&'));
		expect(codes(result.diagnostics)).toEqual(['overflow']);
		timed(() => tokenize('&H' + 'F'.repeat(1_000_000)));
	});
	it('handles a long comment continued over many lines', () => {
		const result = timed(() => tokenize(`' start _\n${'more _\n'.repeat(200_000)}end`));
		expect(result.trivia).toHaveLength(1);
	});
	it('caps the depth of header blocks and still finds the body', () => {
		const n = 64_000;
		const source = `VERSION 5.00\n${'Begin A B\n'.repeat(n)}${'End\n'.repeat(n)}Sub A()\nEnd Sub\n`;
		const result = timed(() => parseModule(source, { limits: { maxNestingDepth: 50 } }));
		expect(result.diagnostics.map((d) => d.message)).toEqual(['Header blocks nested too deeply']);
		const header = result.module.header;
		expect(header && depth(header)).toBeLessThanOrEqual(52);
		expect(result.module.members.map((m) => m.kind)).toEqual(['ProcedureDeclaration']);
	});
});

describe('hard limits', () => {
	it('refuses source over the length limit', () => {
		const run = () => parseModule('x'.repeat(101), { limits: { maxSourceLength: 100 } });
		expect(run).toThrow(VbaLangLimitError);
		expect(run).toThrow(/over the limit of 100/);
		expect(() =>
			tokenizeForHighlight('x'.repeat(101), { limits: { maxSourceLength: 100 } }),
		).toThrow(VbaLangLimitError);
		expect(() => parseModule('x'.repeat(4 * 1024 * 1024 + 1))).toThrow(VbaLangLimitError);
	});
	it('refuses source that produces too many tokens', () => {
		expect(() => parseModule('a '.repeat(1000), { limits: { maxTokens: 500 } })).toThrow(
			expect.objectContaining({ name: 'VbaLangLimitError', limit: 'maxTokens' }),
		);
	});
	it('caps the number of diagnostics', () => {
		const result = timed(() => parseModule('$'.repeat(100_000)));
		expect(result.diagnostics).toHaveLength(1001);
		expect(result.diagnostics.at(-1)?.code).toBe('too-many-diagnostics');
	});
	it('ignores limit overrides that are not positive integers', () => {
		expect(
			parseModule('Sub A()\nEnd Sub', { limits: { maxNestingDepth: -1, maxTokens: Number.NaN } })
				.diagnostics,
		).toEqual([]);
	});
});
