// The path functions of Scripting.FileSystemObject that only look at the text: they accept both
// slashes, never touch the file system and never normalise `..` (Excel, the file_fso_paths case).

const SEP = /[\\/]/;

/** The drive part: `C:` or a UNC share `\\server\share`, else "". */
export function driveOf(path: string): string {
	const drive = /^[A-Za-z]:/.exec(path);
	if (drive) return drive[0];
	const unc = /^[\\/]{2}[^\\/]+[\\/][^\\/]+/.exec(path);
	return unc ? unc[0] : '';
}

/** Where the last name starts and ends, after the drive and without trailing separators. */
function lastName(path: string): { start: number; end: number } {
	const drive = driveOf(path).length;
	let end = path.length;
	while (end > drive && SEP.test(path[end - 1] as string)) end--;
	let start = end;
	while (start > drive && !SEP.test(path[start - 1] as string)) start--;
	return { start, end };
}

/** `GetFileName`: the last name ("" for a drive or its root). */
export function fileNameOf(path: string): string {
	const { start, end } = lastName(path);
	return path.slice(start, end);
}

/** `GetBaseName`: the last name without its extension. */
export function baseNameOf(path: string): string {
	const name = fileNameOf(path);
	const dot = name.lastIndexOf('.');
	return dot < 0 ? name : name.slice(0, dot);
}

/** `GetExtensionName`: what follows the last name's last period. */
export function extensionOf(path: string): string {
	const name = fileNameOf(path);
	const dot = name.lastIndexOf('.');
	return dot < 0 ? '' : name.slice(dot + 1);
}

/** `GetParentFolderName`: the path before the last name, without its trailing separators. */
export function parentOf(path: string): string {
	const { start, end } = lastName(path);
	if (start === end) return '';
	const drive = driveOf(path).length;
	let cut = start;
	while (cut > drive && SEP.test(path[cut - 1] as string)) cut--;
	// A drive's root keeps its separator (the parent of C:\a is C:\); a share's does not.
	if (cut === drive && start > drive) return path.slice(0, drive === 2 ? 3 : drive);
	return path.slice(0, cut);
}

/** `BuildPath(path, name)`: joined with one backslash. */
export function buildPath(path: string, name: string): string {
	if (path === '') return name;
	let end = path.length;
	while (end > 0 && SEP.test(path[end - 1] as string)) end--;
	const head = path.slice(0, end);
	const tail = name.replace(/^[\\/]+/, '');
	return `${head}\\${tail}`;
}

/** `GetTempName`: a random name, `rad` and five hexadecimal digits, `.tmp`. */
export function tempName(random: () => number = Math.random): string {
	const hex = Math.floor(random() * 0x100000)
		.toString(16)
		.toUpperCase()
		.padStart(5, '0');
	return `rad${hex}.tmp`;
}
