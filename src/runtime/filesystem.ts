// VBA.FileSystem ([MS-VBAL] 6.1.2.5) and the file statements (Open, Close, Print #, Input #, ...),
// over the platform the session runs on (`VbaPlatform.files`). Without one, each raises error 445
// naming the operation.
export * from './files/index';
