// The objects `CreateObject` makes on every platform, by lower-case ProgID. They are written in
// the runtime against the host object protocol, so every executor gets the same ones.
import type { VbaObjectFactory } from '../platform';
import { createFileSystemObject } from './fso';

/** The built-in classes, by lower-case ProgID; a platform's own `objects` come first. */
export const BUILTIN_OBJECTS: ReadonlyMap<string, VbaObjectFactory> = new Map<
	string,
	VbaObjectFactory
>([['scripting.filesystemobject', createFileSystemObject]]);
