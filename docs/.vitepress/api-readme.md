# API reference

Generated from the TSDoc comments of the source, one section per public subpath:

| Subpath                                      | Holds                                                                   |
| -------------------------------------------- | ----------------------------------------------------------------------- |
| [`vba-interpreter`](/api/vba-interpreter/)   | `createInterpreter` and the executor contract (re-exported).            |
| [`vba-interpreter/lang`](/api/lang/)         | Lexer, parser, syntax tree, procedure listing, highlighting.            |
| [`vba-interpreter/runtime`](/api/runtime/)   | Values, coercions, operators, `Err`, the library, host object protocol. |
| [`vba-interpreter/semantic`](/api/semantic/) | The bound program model and compile errors.                             |
| [`vba-interpreter/exec`](/api/exec/)         | The executor contract.                                                  |
| [`vba-interpreter/interp`](/api/interp/)     | The tree-walking interpreter.                                           |
| [`vba-interpreter/node`](/api/node/)         | The platform for Node and Bun: files, environment, asynchronous context. |
| [`vba-interpreter/browser`](/api/browser/)   | The platform for web pages: files in memory or browser storage.         |

The [guide](/guide/introduction) explains how the pieces are used together.
