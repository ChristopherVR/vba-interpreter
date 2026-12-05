import { describe, expect, it } from 'vitest';
import { tokenizeForHighlight } from './highlight';

const classes = (source: string) =>
	tokenizeForHighlight(source).map(
		(t) => `${t.kind}:${source.slice(t.span.start.offset, t.span.end.offset)}`,
	);

describe('tokenizeForHighlight', () => {
	it('classifies keywords, types, names, literals and operators', () => {
		expect(classes('Dim s As String: s = Len("a") + 1 \' note')).toEqual([
			'keyword:Dim',
			'identifier:s',
			'keyword:As',
			'type:String',
			'punctuation::',
			'identifier:s',
			'operator:=',
			'identifier:Len',
			'punctuation:(',
			'string:"a"',
			'punctuation:)',
			'operator:+',
			'number:1',
			"comment:' note",
		]);
	});
	it('marks directives, dates, continuations and Rem comments', () => {
		expect(
			classes('#If Win64 Then\nx = #1/1/2000# _\n  + 1\nRem done\n#End If').map(
				(c) => c.split(':')[0],
			),
		).toEqual([
			'directive',
			'identifier',
			'keyword',
			'identifier',
			'operator',
			'date',
			'continuation',
			'operator',
			'number',
			'comment',
			'directive',
			'keyword',
		]);
	});
	it('marks the header and tolerates bad characters', () => {
		const tokens = tokenizeForHighlight('VERSION 1.0 CLASS\nBEGIN\nEND\nx = $ "open');
		expect(tokens.map((t) => t.kind)).toEqual([
			'header',
			'identifier',
			'operator',
			'invalid',
			'string',
		]);
	});
	it('covers the source in order without overlaps', () => {
		const tokens = tokenizeForHighlight('Sub A(): Debug.Print "x"; 1: End Sub');
		for (let i = 1; i < tokens.length; i++)
			expect(tokens[i]?.span.start.offset).toBeGreaterThanOrEqual(
				tokens[i - 1]?.span.end.offset ?? 0,
			);
	});
});
