// The objects `CreateObject` makes on every platform, by lower-case ProgID. They are written in
// the runtime against the host object protocol, so every executor gets the same ones.
import type { VbaObjectFactory } from '../platform';
import { createDictionary } from './dictionary';
import { createFileSystemObject } from './fso';
import { createRegExp } from './regexp';

export { createDictionary, dictionaryObject } from './dictionary';
export { createFileSystemObject } from './fso';
export { createRegExp, regExpObject } from './regexp';

/** An early-bound class name of a built-in object, and the `TypeName` its objects answer. */
interface EarlyClass {
	readonly progId: string;
	/** The library that qualifies it, as the reference names it. */
	readonly library: RegExp;
}

const EARLY: ReadonlyMap<string, EarlyClass> = new Map([
	['dictionary', { progId: 'scripting.dictionary', library: /^scripting$/ }],
	['filesystemobject', { progId: 'scripting.filesystemobject', library: /^scripting$/ }],
	['regexp', { progId: 'vbscript.regexp', library: /^vbscript(_regexp_(10|55))?$/ }],
]);

/**
 * The ProgID of the class an early-bound name creates (`Scripting.Dictionary`, or `RegExp` in a
 * project that references its library), else undefined.
 */
export function earlyBoundProgId(name: string): string | undefined {
	const parts = name.toLowerCase().split('.');
	const known = EARLY.get(parts.at(-1) ?? '');
	if (!known || parts.length > 2) return undefined;
	return parts.length === 1 || known.library.test(parts[0] as string) ? known.progId : undefined;
}

/** The built-in classes, by lower-case ProgID; a platform's own `objects` come first. */
export const BUILTIN_OBJECTS: ReadonlyMap<string, VbaObjectFactory> = new Map<
	string,
	VbaObjectFactory
>([
	['scripting.dictionary', createDictionary],
	['scripting.filesystemobject', createFileSystemObject],
	['vbscript.regexp', createRegExp],
]);
