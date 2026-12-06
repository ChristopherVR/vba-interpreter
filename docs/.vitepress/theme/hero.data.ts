// Build-time data for the home page: a tested example module (docs/examples/vba/hero.bas, run by
// the documentation tests), coloured by the library's own highlighter, and what it prints.
import { readFileSync } from 'node:fs';
import { tokenizeForHighlight } from '../../../src/lang/index';

/** A run of one line of source and how to colour it. */
export interface HeroSegment {
	readonly kind: string;
	readonly text: string;
}

export interface HeroData {
	readonly source: string;
	readonly lines: readonly (readonly HeroSegment[])[];
	readonly output: readonly string[];
}

const example = (name: string) =>
	readFileSync(new URL(`../../examples/vba/${name}`, import.meta.url), 'utf8').replace(
		/\r\n/g,
		'\n',
	);

/** Splits the source into lines of coloured segments, keeping the text between tokens plain. */
export function segment(source: string): HeroSegment[][] {
	const parts: HeroSegment[] = [];
	let at = 0;
	for (const token of tokenizeForHighlight(source)) {
		const { offset: start } = token.span.start;
		const { offset: end } = token.span.end;
		if (start > at) parts.push({ kind: 'plain', text: source.slice(at, start) });
		parts.push({ kind: token.kind, text: source.slice(start, end) });
		at = end;
	}
	if (at < source.length) parts.push({ kind: 'plain', text: source.slice(at) });
	const lines: HeroSegment[][] = [[]];
	for (const part of parts) {
		part.text.split('\n').forEach((piece, i) => {
			if (i > 0) lines.push([]);
			if (piece) lines.at(-1)!.push({ kind: part.kind, text: piece });
		});
	}
	while (lines.length > 1 && lines.at(-1)!.length === 0) lines.pop();
	return lines;
}

export default {
	watch: ['../../examples/vba/hero.bas', '../../examples/vba/hero.output.txt'],
	load(): HeroData {
		const source = example('hero.bas');
		return {
			source,
			lines: segment(source),
			output: example('hero.output.txt').replace(/\n$/, '').split('\n'),
		};
	},
};
