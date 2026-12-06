// VBA path strings to platform paths. A program sees one drive (`C:` by default) whose root is the
// platform's root; every path is resolved here, before a platform sees it, so no platform has to
// parse Windows paths or defend against `..`, device names, stream names or other drives.
import { VbaRuntimeError, raise } from '../errors';
import type { VbaFilePath } from '../platform';

/** Windows device names, reserved with any extension (`NUL.txt` is the null device). */
const DEVICE =
	/^(con|prn|aux|nul|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]|conin\$|conout\$|clock\$)$/i;
/** Characters no file name may hold (wildcards are allowed only where a pattern is expected). */
const FORBIDDEN = /[\u0000-\u001f<>"|:\\/]/;
const WILDCARD = /[*?]/;
const MAX_SEGMENT = 255;
const MAX_PATH = 259;

/** Error 52: the name cannot be a file name. */
const badName = (): never => raise(52);

/** Checks one name of a path: no device names, stream names, reserved characters or trailing dots. */
function checkSegment(name: string, wildcards: boolean): string {
	if (name.length > MAX_SEGMENT) badName();
	if (FORBIDDEN.test(name)) badName();
	if (!wildcards && WILDCARD.test(name)) badName();
	// Windows drops trailing dots and spaces, so `a.txt.` would alias `a.txt`: refuse instead.
	if (/[. ]$/.test(name) && name !== '.' && name !== '..') badName();
	const base = (name.split('.')[0] ?? '').trimEnd();
	if (DEVICE.test(base)) badName();
	return name;
}

/** A name the platform listed or the program gave for one entry: error 52 unless it is valid. */
export const checkName = (name: string): string =>
	name === '' || name === '.' || name === '..' ? badName() : checkSegment(name, false);

/** Whether a name may reach a platform (a listing hides the others). */
export function isValidName(name: string): boolean {
	try {
		checkName(name);
		return true;
	} catch {
		return false;
	}
}

/** Error 52 when a path would be longer than Windows allows (`C:\` and the names). */
function checkLength(names: VbaFilePath): VbaFilePath {
	let length = 3 + Math.max(0, names.length - 1);
	for (const n of names) length += n.length;
	return length > MAX_PATH ? badName() : names;
}

/** `name` inside `folder`, checked as {@link resolvePath} checks names (error 52). */
export const childPath = (folder: VbaFilePath, name: string): VbaFilePath =>
	checkLength([...folder, checkName(name)]);

export interface PathOptions {
	/** The drive letter the program sees. */
	readonly drive: string;
	/** The folder a relative path starts from (`CurDir`, or a Folder object's own path). */
	readonly cwd: VbaFilePath;
	/** Allow `*` and `?` in the last name (Dir, Kill). */
	readonly wildcards?: boolean;
	/** A `..` at the root stays there, as GetAbsolutePathName does, rather than error 76. */
	readonly clamp?: boolean;
}

/**
 * Resolves a path as a VBA program writes it (`data\a.txt`, `C:\data\a.txt`, `\data`, `C:a.txt`,
 * `./a.txt`) to the names under the platform root. Errors: 52 for an empty or malformed name, a
 * UNC or device path, a stream name or a reserved name; 68 (Device unavailable) for another
 * drive; 76 (Path not found) for a `..` above the root.
 */
export function resolvePath(text: string, options: PathOptions): VbaFilePath {
	let rest = text.replace(/\//g, '\\');
	if (rest === '' || rest.length > MAX_PATH) badName();
	if (rest.startsWith('\\\\')) badName();
	let names: string[] = [...options.cwd];
	const drive = /^([A-Za-z]):/.exec(rest);
	if (drive) {
		if ((drive[1] as string).toUpperCase() !== options.drive.toUpperCase())
			throw new VbaRuntimeError(68);
		rest = rest.slice(2);
	}
	if (rest.startsWith('\\')) names = [];
	const parts = rest.split('\\');
	parts.forEach((part, i) => {
		if (part === '' || part === '.') return;
		if (part === '..') {
			if (names.length === 0) {
				if (options.clamp) return;
				throw new VbaRuntimeError(76);
			}
			names.pop();
			return;
		}
		names.push(checkSegment(part, options.wildcards === true && i === parts.length - 1));
	});
	return checkLength(names);
}

/** The path as the program sees it: `C:\data\a.txt` (`C:\` for the root). */
export function displayPath(path: VbaFilePath, drive: string): string {
	return `${drive.toUpperCase()}:\\${path.join('\\')}`;
}

/** Whether a name holds a wildcard. */
export const hasWildcard = (name: string): boolean => WILDCARD.test(name);

/**
 * A `Dir`/`Kill` pattern as a matcher, case-insensitive as Windows is: `*` any run, `?` one
 * character. `*.*` matches every name, with or without a dot.
 */
export function wildcardMatcher(pattern: string): (name: string) => boolean {
	if (pattern === '*.*' || pattern === '*') return () => true;
	const source = pattern
		.split('')
		.map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[\\^$.+()[\]{}|]/g, '\\$&')))
		.join('');
	const re = new RegExp(`^${source}$`, 'is');
	return (name) => re.test(name);
}

/** Whether two paths name the same file (Windows compares names without case). */
export const samePath = (a: VbaFilePath, b: VbaFilePath): boolean =>
	a.length === b.length && a.every((n, i) => n.toLowerCase() === (b[i] as string).toLowerCase());
