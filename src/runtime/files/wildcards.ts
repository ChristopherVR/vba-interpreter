// Dir, Kill and FileSystemObject patterns: `*` is any run of characters, `?` one character, and
// case does not matter. A pattern is matched with two pointers that never go back further than the
// last `*`, so a name costs at most its length times the pattern's, whatever a program writes.
import type { VbaDirEntry } from '../platform';
import type { FileWork } from './work';

/** One UTF-16 unit without case, keeping its length (a lower-cased `\u0130` is two units). */
const fold = (c: string): string => {
	const lower = c.toLowerCase();
	return lower.length === 1 ? lower : c;
};

const units = (text: string): string[] => text.split('').map(fold);

/** Whether a pattern without a `.` that ends in `*.` asks for names without an extension. */
const NO_EXTENSION = /^[^.]*\*\.$/;

export const wantsNoExtension = (pattern: string): boolean => NO_EXTENSION.test(pattern);

/**
 * A `Dir`/`Kill` pattern as a matcher, case-insensitive as Windows is: `*` any run, `?` one
 * character. `*.*` matches every name, with or without a dot, and `*.` those without one.
 */
export function wildcardMatcher(pattern: string): (name: string) => boolean {
	if (pattern === '*.*' || pattern === '*') return () => true;
	const bare = wantsNoExtension(pattern);
	const p = units((bare ? pattern.slice(0, -1) : pattern).replace(/\*+/g, '*'));
	return (name) => (!bare || !name.includes('.')) && matchUnits(p, units(name));
}

function matchUnits(p: readonly string[], n: readonly string[]): boolean {
	let i = 0;
	let j = 0;
	/** The last `*` passed, and where in the name the characters after it were last tried. */
	let star = -1;
	let from = 0;
	while (j < n.length) {
		if (p[i] === '*') {
			star = i++;
			from = j;
		} else if (i < p.length && (p[i] === '?' || p[i] === n[j])) {
			i++;
			j++;
		} else if (star >= 0) {
			i = star + 1;
			j = ++from;
		} else return false;
	}
	while (p[i] === '*') i++;
	return i === p.length;
}

/** The entries of a listing a pattern matches, asking the run whether it may go on. */
export function matchEntries(
	w: FileWork,
	entries: readonly VbaDirEntry[],
	pattern: string,
): VbaDirEntry[] {
	const match = wildcardMatcher(pattern);
	return entries.filter((e, i) => {
		if (i % 256 === 255) w.check();
		return match(e.name);
	});
}
