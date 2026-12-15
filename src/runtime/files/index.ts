export { encodeRecord, fileGet, fileGetInto, filePut, type RecordShape } from './binary';
export * from './ops';
export { displayPath, resolvePath, wildcardMatcher, type PathOptions } from './paths';
export { fileClose, fileLock, fileOpen, fileWidth } from './statements';
export {
	FileTable,
	OpenFile,
	decodeAnsi,
	encodeAnsi,
	type FileMode,
	type OpenRequest,
} from './table';
export {
	fileInput,
	fileInputChars,
	fileInputBytes,
	fileLineInput,
	filePrint,
	fileWrite,
	writeItem,
	type InputKind,
} from './text';
