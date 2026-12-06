// The lexer's fixed symbols ([MS-VBAL] 3.3.5.4, 3.4): punctuators, with `=<`, `=>` and `><` read as
// `<=`, `>=` and `<>`, and the conditional compilation directives that follow a `#` at the start
// of a line. Both scanners are pure: they look at the source and say what is there.
import type { DirectiveToken, Punctuator } from '../tokens';
import { isNamePart } from './scanner';

const TWO_CHAR: Readonly<Record<string, Punctuator>> = {
	':=': ':=',
	'<>': '<>',
	'<=': '<=',
	'>=': '>=',
	'=<': '<=',
	'=>': '>=',
	'><': '<>',
};
const ONE_CHAR = new Set('(),;:.!#=<>+-*/\\^&');
const DIRECTIVES: Readonly<Record<string, DirectiveToken['directive']>> = {
	if: 'if',
	elseif: 'elseif',
	else: 'else',
	end: 'end',
	endif: 'endif',
	const: 'const',
};

/** The punctuator at `pos` and its length in the source, or null when there is none. */
export function scanPunctuator(
	source: string,
	pos: number,
): { readonly value: Punctuator; readonly length: number } | null {
	const pair = TWO_CHAR[source.slice(pos, pos + 2)];
	if (pair) return { value: pair, length: 2 };
	const ch = source.charAt(pos);
	return ONE_CHAR.has(ch) ? { value: ch as Punctuator, length: 1 } : null;
}

/** The directive a `#` at `pos` starts (`#If`, `# Const`) and its length, or null. */
export function scanDirective(
	source: string,
	pos: number,
): { readonly directive: DirectiveToken['directive']; readonly length: number } | null {
	const match = /^#[ \t]*([A-Za-z]+)/.exec(source.slice(pos, pos + 16));
	const directive = match?.[1] ? DIRECTIVES[match[1].toLowerCase()] : undefined;
	if (!match || !directive || isNamePart(source.charAt(pos + match[0].length))) return null;
	return { directive, length: match[0].length };
}
