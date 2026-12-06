# vba-interpreter

A sandboxed VBA (Visual Basic for Applications) language library in TypeScript.

- `vba-interpreter/lang`: lexer, conditional compilation and parser for the [MS-VBAL] language
  specification. Typed syntax tree with source spans, error recovery with diagnostics, procedure
  listing with detection of code that runs automatically (`Auto_Open`, `Workbook_Open`, ...), and
  tokens for syntax highlighting.
- `vba-interpreter/runtime`: VBA's value types and exact Currency/Decimal arithmetic, coercions, operators, `Err`, the
  standard library (strings, conversion, dates, maths, financial, `Format`, Collection) and a host
  object protocol. Checked against about 3,450 values captured from real Excel.
- Interpreter (in progress): runs macro source without `eval`, within time, step and memory limits.

Host applications supply their object model (for example a spreadsheet's `Range`) through the host
object protocol. Library code never touches the network or the file system.

```ts
import { parseModule, listProcedures } from 'vba-interpreter/lang';

const { module, diagnostics } = parseModule('Sub Hello()\r\n  MsgBox "Hi"\r\nEnd Sub\r\n');
const macros = listProcedures(module).filter((p) => p.isMacro);
```

See `src/lang/README.md` for the syntax tree.

## License

Apache-2.0
