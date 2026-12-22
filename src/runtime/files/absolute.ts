// FileSystemObject.GetAbsolutePathName: a path written out from its drive's root. It only reads
// text and never touches files, so wildcards, shares and other drives come through; whatever a
// program then opens is resolved and checked again by paths.ts.
import { raise } from '../errors';
import type { VbaFilePath } from '../platform';
import { displayPath } from './paths';

/** The longest path Windows takes in any form. */
const MAX_TEXT = 32_767;

/** Applies `names` to `base`: `.` stays, `..` goes up and stops at the root. */
function walk(base: readonly string[], names: readonly string[]): string[] {
	const out = [...base];
	for (const name of names) {
		if (name === '..') out.pop();
		else if (name !== '' && name !== '.') out.push(name);
	}
	return out;
}

/** The absolute form of `text`, from the current folder `cwd` of the program's `drive`. */
export function absolutePath(text: string, drive: string, cwd: VbaFilePath): string {
	if (text.length > MAX_TEXT) raise(52);
	const path = text.replace(/\//g, '\\');
	if (path.startsWith('\\\\')) {
		const [server = '', share = '', ...rest] = path.slice(2).split('\\');
		return `\\\\${[server, share, ...walk([], rest)].join('\\')}`;
	}
	const named = /^([A-Za-z]):/.exec(path)?.[1];
	const rest = named ? path.slice(2) : path;
	const own = !named || named.toUpperCase() === drive.toUpperCase();
	// Another drive has no current folder here: its paths start at its root.
	const names = walk(own && !rest.startsWith('\\') ? cwd : [], rest.split('\\'));
	return own ? displayPath(names, drive) : `${named}:\\${names.join('\\')}`;
}
