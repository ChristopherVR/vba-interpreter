# vba-interpreter

A sandboxed VBA (Visual Basic for Applications) language library in TypeScript.

- `vba-interpreter/lang`: lexer, conditional compilation and parser for the [MS-VBAL] language
  specification. Typed syntax tree with source spans, error recovery with diagnostics, procedure
  listing with detection of code that runs automatically (`Auto_Open`, `Workbook_Open`, ...), and
  tokens for syntax highlighting.
- `vba-interpreter/runtime`: VBA's value types and exact Currency/Decimal arithmetic, coercions, operators, `Err`, the
  standard library (strings, conversion, dates, maths, financial, `Format`, Collection) and a host
  object protocol. Checked against about 3,450 values captured from real Excel.
- `vba-interpreter/semantic`: binds a parsed project: symbols, scopes, static types, call sites and
  compile errors in the VBA editor's wording. Shared by every executor.
- `vba-interpreter/exec`: the executor contract (`VbaProgram`, `VbaRunResult`, limits) that the
  interpreter and other executors implement, and the pieces they share so they behave alike: the
  limit guard, the mapping of a run's ending to its result, the compile gate.
- `vba-interpreter` (also `vba-interpreter/interp`): `createInterpreter`, a tree-walking
  interpreter that runs macro source without `eval`, within step, time and call depth limits
  and per-value size limits (string length, array elements), with cancellation. There is no
  aggregate memory budget: many values each under the limits can still use a lot of memory, so
  run untrusted macros in a worker the host can terminate. Checked against a corpus of macros captured from real Excel.

Host applications supply their object model (for example a spreadsheet's `Range`) through the host
object protocol. Library code never touches the network or the file system.

```ts
import { parseModule, listProcedures } from 'vba-interpreter/lang';

const { module, diagnostics } = parseModule('Sub Hello()\r\n  MsgBox "Hi"\r\nEnd Sub\r\n');
const macros = listProcedures(module).filter((p) => p.isMacro);
```

```ts
import { createInterpreter } from 'vba-interpreter';

const program = createInterpreter({
	modules: [
		{
			name: 'Module1',
			kind: 'standard',
			source: 'Sub Hello()\r\n  Debug.Print 6 * 7\r\nEnd Sub\r\n',
		},
	],
	session: { debug: { print: (line) => console.log(line) } },
	limits: { maxMillis: 2_000 },
});
const result = await program.run('Hello'); // { status: 'completed', ok: true, steps: ... }
```

See `src/lang/README.md` for the syntax tree and `docs/architecture.md` for how the layers fit.

## License

Apache-2.0
