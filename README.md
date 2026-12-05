# vba-interpreter

A sandboxed VBA (Visual Basic for Applications) language library in TypeScript: lexer and parser for the
[MS-VBAL] language specification, a runtime with VBA's value types, coercions, operators, error
model and standard library, and a tree-walking interpreter that runs macro source without `eval`.

Host applications supply their object model (for example a spreadsheet's `Range` and `Worksheet`)
through one host object protocol. Nothing here touches the network or the file system.

Status: under construction.

## License

Apache-2.0
