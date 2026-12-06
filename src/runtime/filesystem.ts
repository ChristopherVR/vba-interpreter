// VBA.FileSystem ([MS-VBAL] 6.1.2.5) and the file statements (Open, Close, Print #, Input #, ...).
// Documents run sandboxed, with no access to the user's disk, so every file operation raises
// error 445 naming the operation, instead of pretending to succeed.
import { notSupported } from './errors';

const unsupported = (name: string) => (): never => notSupported(name);

/** VBA's `CurDir` function: always error 445, as there is no file system here. */
export const curDir = unsupported('CurDir');
/** VBA's `Dir` function: always error 445, as there is no file system here. */
export const dir = unsupported('Dir');
/** VBA's `EOF` function: always error 445, as there is no file system here. */
export const eof = unsupported('EOF');
/** VBA's `FileAttr` function: always error 445, as there is no file system here. */
export const fileAttr = unsupported('FileAttr');
/** VBA's `FileDateTime` function: always error 445, as there is no file system here. */
export const fileDateTime = unsupported('FileDateTime');
/** VBA's `FileLen` function: always error 445, as there is no file system here. */
export const fileLen = unsupported('FileLen');
/** VBA's `FreeFile` function: always error 445, as there is no file system here. */
export const freeFile = unsupported('FreeFile');
/** VBA's `Loc` function: always error 445, as there is no file system here. */
export const loc = unsupported('Loc');
/** VBA's `LOF` function: always error 445, as there is no file system here. */
export const lof = unsupported('LOF');
/** VBA's `Seek` function and statement: always error 445, as there is no file system here. */
export const seek = unsupported('Seek');
/** VBA's `GetAttr` function: always error 445, as there is no file system here. */
export const getAttr = unsupported('GetAttr');
/** VBA's `ChDir` statement: always error 445, as there is no file system here. */
export const chDir = unsupported('ChDir');
/** VBA's `ChDrive` statement: always error 445, as there is no file system here. */
export const chDrive = unsupported('ChDrive');
/** VBA's `FileCopy` statement: always error 445, as there is no file system here. */
export const fileCopy = unsupported('FileCopy');
/** VBA's `Kill` statement: always error 445, as there is no file system here. */
export const kill = unsupported('Kill');
/** VBA's `MkDir` statement: always error 445, as there is no file system here. */
export const mkDir = unsupported('MkDir');
/** VBA's `RmDir` statement: always error 445, as there is no file system here. */
export const rmDir = unsupported('RmDir');
/** VBA's `SetAttr` statement: always error 445, as there is no file system here. */
export const setAttr = unsupported('SetAttr');
/** The `Open` statement (and with it Close, Print #, Write #, Input #, Line Input #, Get, Put). */
export const openFile = unsupported('Open');
