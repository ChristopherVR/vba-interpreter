// The editor's own limits on source text: 1023 characters in a physical line and 255 in a name.
// Both checks are linear in the source, whose length and token count are already bounded.
import type { DiagnosticBag } from './diagnostics';
import type { SourcePosition } from './span';
import type { Token } from './tokens';

/** The most characters a physical line can hold. */
const MAX_LINE = 1023;
/** The most characters a name can have. */
const MAX_NAME = 255;

/** Attribute lines are hidden in the editor and written by the host, which does not wrap them. */
const ATTRIBUTE = /^[ \t]*Attribute[ \t]/i;

/** Reports lines (from `start`, after a module header) and names VBA's editor cannot hold. */
export function checkSourceLimits(
	source: string,
	start: SourcePosition,
	tokens: readonly Token[],
	diagnostics: DiagnosticBag,
): void {
	for (const token of tokens)
		if (token.kind === 'word' && token.name.length > MAX_NAME)
			diagnostics.add('identifier-too-long', 'Identifier too long', token.span);
	let { offset, line } = start;
	const base = start.column - 1;
	let column = base;
	while (offset < source.length) {
		let end = offset;
		while (end < source.length && source[end] !== '\n' && source[end] !== '\r') end++;
		const length = column + end - offset;
		if (length > MAX_LINE && !ATTRIBUTE.test(source.slice(offset, offset + 64)))
			diagnostics.add('line-too-long', 'Line too long', {
				start: { offset, line, column: column + 1 },
				end: { offset: end, line, column: length + 1 },
			});
		offset = end + (source[end] === '\r' && source[end + 1] === '\n' ? 2 : 1);
		line++;
		column = 0;
	}
}
