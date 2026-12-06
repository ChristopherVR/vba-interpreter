// VBA.FileSystem ([MS-VBAL] 6.1.2.5) and the file statements (Open, Close, Print #, Input #, ...).
// Documents run sandboxed, with no access to the user's disk, so every file operation raises
// error 445 naming the operation, instead of pretending to succeed.
import { notSupported } from './errors';

const unsupported = (name: string) => (): never => notSupported(name);

export const curDir = unsupported('CurDir');
export const dir = unsupported('Dir');
export const eof = unsupported('EOF');
export const fileAttr = unsupported('FileAttr');
export const fileDateTime = unsupported('FileDateTime');
export const fileLen = unsupported('FileLen');
export const freeFile = unsupported('FreeFile');
export const loc = unsupported('Loc');
export const lof = unsupported('LOF');
export const seek = unsupported('Seek');
export const getAttr = unsupported('GetAttr');
export const chDir = unsupported('ChDir');
export const chDrive = unsupported('ChDrive');
export const fileCopy = unsupported('FileCopy');
export const kill = unsupported('Kill');
export const mkDir = unsupported('MkDir');
export const rmDir = unsupported('RmDir');
export const setAttr = unsupported('SetAttr');
/** The `Open` statement (and with it Close, Print #, Write #, Input #, Line Input #, Get, Put). */
export const openFile = unsupported('Open');
