import { describe, expect, it } from 'vitest';
import { parseModule } from '../parse';
import { likeText } from './cc-text';

const value = (expression: string) => {
	const r = parseModule(`#If ${expression} Then\n#End If\n`);
	return r.diagnostics[0]?.message ?? r.module.directives[0]?.value;
};

describe('text in #If expressions', () => {
	it.each([
		['"abc" Like "a*"', -1],
		['"abc" Like "A?C"', -1],
		['"abc" Like "a?"', 0],
		['"a1" Like "[a-c]#"', -1],
		['"x" Like "[!a-c]"', -1],
		['"b" Like "[!a-c]"', 0],
		['"aXbXc" Like "a*x*c"', -1],
		['"" Like "*"', -1],
		['"a" Like "[]a"', -1],
		['"a-b" Like "a[-]b"', -1],
		['"a" Like "[a"', 'Invalid pattern string'],
		['"a" Like "[c-a]"', 'Invalid pattern string'],
	])('%s', (expression, expected) => {
		expect(value(expression)).toBe(expected);
	});
	it('compares strings without regard to case (Option Compare Text)', () => {
		expect(value('"ABC" = "abc"')).toBe(-1);
		expect(value('"abc" < "ABD"')).toBe(-1);
		expect(value('"abc" <> "abd"')).toBe(-1);
	});
	it('refuses a constant that doubles without end', () => {
		const source = `#Const A = "0123456789"\n${'#Const A = A & A\n#Const B = A + A\n'.repeat(60)}`;
		const r = parseModule(source);
		expect(r.diagnostics[0]?.message).toBe('Out of string space');
	});
	it('bounds the matching work of a module', () => {
		const budget = { left: 10_000 };
		expect(likeText('a'.repeat(1000), `*${'a'.repeat(500)}b`, budget)).toBeUndefined();
		const grow = '#Const A = "aaaaaaaa"\n' + '#Const A = A & A\n'.repeat(10);
		const started = Date.now();
		const r = parseModule(
			`${grow}${'#If A Like "*" & A & "b" Then\n#End If\n#If A Like "*b*c" & A Then\n#End If\n'.repeat(2000)}`,
		);
		expect(Date.now() - started).toBeLessThan(5_000);
		expect(r.diagnostics.some((d) => d.message === 'Expression too complex')).toBe(true);
	});
});
