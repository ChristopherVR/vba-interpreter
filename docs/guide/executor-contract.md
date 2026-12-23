# The executor contract

This page is for people writing another way to run VBA (a compiler, a debugger) or wrapping the
interpreter. An **executor** is anything that takes a VBA project and runs its procedures; the
contract is the set of types every executor implements, so a host can swap one for another.

`vba-interpreter/exec` defines what it means to run a VBA project, as types and defaults only:

```text
type CompileVba = (options: VbaProgramOptions) => VbaProgram
```

The interpreter's `createInterpreter` is a `CompileVba`. So is a compiler from VBA to JavaScript
built on the same `lang`, `semantic` and `runtime` subpaths. A host codes against the contract,
never against one executor, and can choose or swap executors without changing its object model,
UI or trust logic.

| Type                   | Role                                                                                    |
| ---------------------- | --------------------------------------------------------------------------------------- |
| `VbaSourceModule`      | One module with `name`, `kind`, `source` and optional `basic`.                          |
| `VbaProgramOptions`    | Modules, host objects, session, limits, `#Const` values and the cancel sources.         |
| `VbaSessionOptions`    | UI, debug sink, locale, clock, environment variables, project name, platform.           |
| `VbaExecLimits`        | The runtime's allocation limits plus `maxSteps` and `maxMillis`; `DEFAULT_EXEC_LIMITS`. |
| `VbaProgram`           | `diagnostics`, `isRunning`, `procedures()`, `run`, `fireEvent`, `reset`, `dispose`.     |
| `VbaProcedure`         | A procedure as the Macros dialog sees it, with its module and whether it can run.       |
| `VbaRunResult`         | `status`, `ok`, `value`, `error`, `message`, `steps`.                                   |
| `VbaRunError`          | `number`, `description`, `source`, where it was raised, and the `stack`.                |
| `VbaCallbackError`     | What a host gets when its call into a program object fails outside a run.               |
| `VbaProgramDiagnostic` | A parse or compile diagnostic with its module.                                          |

## Plain Basic modules

Set `basic: true` on an individual source module to enable the interpreter's plain Basic
assignment, color, search, calendar, array and conversion rules. Other modules keep VBA semantics. The same flag is available on
`parseModule` options and `bindProgram` source inputs.

::: code-group
<<< @/examples/plain-basic.ts [plain-basic.ts]
<<< @/examples/plain-basic.output.txt [output]
:::

In this example the host supplies `ThisComponent` through `globals`. A bare assignment to an
Object variable, parameter or function result binds an object reference. For a Variant,
including an implicit local, the interpreter keeps an object reference when the expression
evaluates to an object and stores scalar values normally. These rules also apply to typed
record fields and array elements, including arrays held in a Variant. Explicit `Let` and
`Set`, qualified host properties and typed scalar coercion keep their VBA behavior.
Executors can pass the target's binding and invocation to `basicAssignment` in the semantic
layer. Dynamic indexes still need the array's actual element type.

An optional [`Option VBASupport 0` header](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03103350.html)
confirms the host's selection. It must appear at most once before declarations. The source
cannot switch dialects. Plain Basic modules reject conditional compilation and
`Option VBASupport 1`. The [optional Set syntax](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03103700.html)
adds no services, object models or host permissions. Other language and library behavior
continues to follow the interpreter's VBA subset.

### Colors in plain Basic

The module selects the color packing order. Plain Basic
[`RGB`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03010305.html)
returns a Long in `&HRRGGBB` order. For example, `RGB(1, 2, 3)` gives 66051.
VBA modules and explicitly qualified `VBA.RGB` calls use `&HBBGGRR` and give 197121.
For a LibreOffice module with `Option VBASupport 1`, the host selects ordinary VBA
and removes the header before parsing. A single project can contain both kinds of
module. An existing Long keeps its bits when passed between them.

In a plain Basic module, [`Red`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03010303.html),
[`Green`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03010302.html)
and [`Blue`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03010301.html)
return Integer components from a Long using the plain Basic order. The interpreter
supports the documented channel range 0 to 255 and raises error 5 outside it.
The VBA functions and qualified VBA library catalogue are unchanged.

Executors can use the bound entry's `runtime` name for dispatch. The semantic
package exports the plain Basic entries as `BASIC_FUNCTIONS`. A cache keyed only
by function name could confuse plain `RGB` with `VBA.RGB` in the same procedure.

### Search and comparison in plain Basic

Unqualified [`InStr`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03120401.html)
and [`Replace`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/replace.html)
ignore case by default. For example, `InStr("Invoice Total", "total")` gives 9.
For `InStr`, supply `Start` when specifying `Compare`. A comparison value of 0
requires matching case. The result is an Integer when it fits, and the
interpreter uses a Long for larger positions to avoid truncating the offset.
`Replace` accepts Boolean comparison flags, so
`Replace("aBb", "b", "X", Compare:=False)` gives `"aBX"`.

[`StrComp`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03120403.html)
uses the opposite explicit flags. Zero ignores case and one respects case.
The published reference leaves its omitted flag unspecified, so the interpreter
retains the module comparison setting in that case. These functions share the
runtime's bounded text search and collation rules. Locale-specific matches can
differ from LibreOffice. The same defaults apply with `Option Compatible`.
Qualified calls such as `VBA.InStr` use VBA rules.

### Calendar functions in plain Basic

[`DateSerial`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03030101.html)
maps years 0 to 99 to 1900 through 1999. For example, `DateSerial(24, 2, 29)`
gives 29 February 1924. It accepts months 1 through 12 and days 1 through 31.
An excess day in a short month carries into the next month.

[`CDateFromIso`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03030108.html)
accepts complete dates in `YYYYMMDD` or `YYYY-MM-DD` form and rejects nonexistent
days. [`CDateToIso`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03030107.html)
returns `YYYYMMDD` from a date serial. Both functions use the proleptic Gregorian
calendar and the interpreter's supported years 0100 through 9999. Two-digit
ISO years, BCE dates and extended years are outside this subset and raise
error 5. These functions are also available with `Option Compatible`.

### Arrays in plain Basic

[`DimArray`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03104300.html)
creates a resizable Variant array from an upper bound per dimension.
For example, `DimArray(2, 2, 4)` with the default base has 45 elements,
all initially Empty. `DimArray()` returns an empty sequence. The same
rank, element count and work limits apply as for an array allocated by
`ReDim`. VBA modules and qualified VBA library calls do not expose this function.

The interpreter applies [`Option Base`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03103200.html)
to implicit lower bounds in `Dim`, `ReDim` and `DimArray`. It treats
each supplied upper bound as inclusive. The reference specifies the lower
bound for base 1 but gives no matching upper-bound example, so that case
has not been independently verified in LibreOffice.

### Integer conversion and type constants in plain Basic

[`CInt`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03100500.html)
reads a leading number from a string. For example, `CInt("12 kg")`
returns 12, and `CInt("unknown")` returns zero. It recognizes regional
decimal and group separators, decimal exponents using E or D, and
`&H` and `&O` integer prefixes. Invalid radix digits or more than eight
hexadecimal digits or eleven octal digits produce zero. Values outside
the Integer range after rounding raise error 6. Exact ties follow the
runtime's existing round-to-even rule. Regular VBA and qualified
`VBA.CInt` calls retain the stricter VBA numeric parser.

The [Basic type constants](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/03103600.html)
`V_EMPTY`, `V_NULL`, `V_INTEGER`, `V_LONG`, `V_SINGLE`, `V_DOUBLE`,
`V_CURRENCY`, `V_DATE` and `V_STRING` name the corresponding `VarType`
values from 0 through 8. They are available through `BASIC_CONSTANTS`
in the semantic package and in unqualified plain Basic source.

### Compatible declarations and external data structures

In a plain Basic module, [`Option Compatible`](https://help.libreoffice.org/latest/en-US/text/sbasic/shared/compatible.html)
in the header allows `Dim` to omit `New` for a project class, a Collection or a registered
data structure. Each variable and array element gets its own instance on first use.
A generic `Object` still starts as `Nothing`. Named arguments, default parameter values
and Latin-1 letters in identifiers already work in the common syntax. The interpreter
does not preload libraries or alter the host's available services.

The interpreter accepts `dataStructs` as a map of names to synchronous factories. Each
factory must return a fresh `VbaObject`. The host defines the fields and their types.
Names are matched in full, ignoring case. A qualified name cannot fall back to an unrelated
project class. Only plain Basic `New` and auto-instantiated declarations use this registry.
`CreateObject` and ordinary VBA modules cannot construct these types through it.

::: code-group
<<< @/examples/basic-records.ts [basic-records.ts]
<<< @/examples/basic-records.output.txt [output]
:::

Register up to 256 type names of at most 255 characters each. The optional
`maxDataStructs` setting limits constructions in one run, including nested calls.
The default is 4096. Exceeding it raises error 7. A missing factory or a factory
that reuses an object raises error 429. A host that binds modules separately can
pass the registered names to `bindProgram` as `dataStructs`.

## What an executor must do

An executor is conforming when it:

- binds with `bindProgram` from `vba-interpreter/semantic`, so names, calls and compile errors
  are decided the same way;
- computes values only with `vba-interpreter/runtime`, so conversions, operators and the library
  agree to the bit;
- talks to host objects only through the `VbaObject` protocol, awaiting members that answer with
  a Promise;
- enforces every limit and cancel source, and never lets a JavaScript exception escape `run`;
- serializes runs, keeps module state between them, resets it on `End` and `reset()` and drops
  it on `dispose`;
- passes the [conformance corpus](./conformance).

## Wrapping an executor

Because the contract is small, cross-cutting concerns (auditing, metrics, a trust check before
the first run) can wrap any executor:

::: code-group
<<< @/examples/custom-executor.ts [custom-executor.ts]
<<< @/examples/custom-executor.output.txt [output]
:::

## Shared pieces

`vba-interpreter/exec` also exports what both executors use, so they agree on the edges:

- `LimitGuard` counts steps, watches the clock and reads the cancel sources for one run.
- `LastingRace` races many waits against one Promise that lasts as long as the run, and keeps
  nothing of a wait that is over.
- `outcomeOf`, `completed`, `compileFailure` and `notRun` turn the way a run ended into a
  `VbaRunResult`, and `isTrappable` says what `On Error` may catch.
- `CompileGate` decides which procedures a compile error blocks, so both executors refuse the
  same ones.
- `normalizeDocumentObjects` looks up `globals` and `documentObjects` by case-insensitive name.
- `MAX_STACK_FRAMES` caps the `stack` of a `VbaRunError`.
- `refsOf` makes the references `fireEvent` takes.

The [API reference](../api/exec/) documents each one.

## Next

[The conformance corpus](./conformance) is how an executor shows that it behaves like Excel.
