# Values and the runtime

This page explains how VBA values look from TypeScript: how to pass arguments to a macro, read
what it returns, and use VBA's own conversions and operators in your code.

In VBA, a **Variant** is a variable that can hold any type of value and remembers which type it
holds. Every value in this library is shaped like a Variant: a small object with its type number
and its content.

`vba-interpreter/runtime` is VBA's run-time library as plain TypeScript: the value model,
conversions, operators, the error model, the standard library and the host object protocol. Both
executors call it (the interpreter, and generated code from a compiler), and a host may call it
directly, for example to build arguments for `run` or to read a result.

## The value model

Every value is a small immutable object tagged with its `VarType` number in `vt`:

| `vt` | Type              | `v` holds                                                           | Build with               |
| ---- | ----------------- | ------------------------------------------------------------------- | ------------------------ |
| 0    | Empty             | (nothing)                                                           | `EMPTY`                  |
| 1    | Null              | (nothing)                                                           | `NULL`                   |
| 2, 3 | Integer, Long     | a JS number                                                         | `vInt`, `vLng`           |
| 4, 5 | Single, Double    | a JS number (Single rounded to single precision)                    | `vSng`, `vDbl`           |
| 6    | Currency          | a `bigint` count of ten-thousandths                                 | `vCur`                   |
| 7    | Date              | an OLE Automation date serial                                       | `vDate`                  |
| 8    | String            | a JS string (UTF-16, like VBA's BSTR)                               | `vStr`                   |
| 9    | Object            | a `VbaObject`, or `null` for `Nothing`                              | `vObj`, `NOTHING`        |
| 10   | Error             | an error number (`CVErr`); `MISSING` for omitted optional arguments | `vErr`                   |
| 11   | Boolean           | a JS boolean                                                        | `vBool`, `TRUE`, `FALSE` |
| 14   | Decimal           | a `bigint` mantissa `v` and a scale `s`                             | `vDec`                   |
| 17   | Byte              | a JS number                                                         | `vByte`                  |
| 20   | LongLong          | a `bigint`                                                          | `vLLng`                  |
| 36   | User-defined type | a `Udt` record                                                      | `vUdt`                   |
| 8192 | Array             | a `VbaArray`                                                        | `vArr`                   |

`VT` names the numbers. `fromJs(value)` converts a plain JavaScript number, string, boolean,
bigint, `Date`, `null` or `undefined` to the matching Variant, and `toStr`, `toDbl`, `toLng`,
`toBool` and friends convert back with VBA's rules. Currency and Decimal arithmetic is exact.

## Coercion and operators

Operators are functions: `add`, `sub`, `mul`, `div`, `idiv`, `mod`, `pow`, `neg`, `cat`, the
comparisons `eq`, `ne`, `lt`, `le`, `gt`, `ge`, the logical `and`, `or`, `xor`, `eqv`, `imp`,
`not`, and `like`. They follow [MS-VBAL]'s rules for operand types: `"1" + 2` adds and `"1" + "2"`
concatenates, Integer arithmetic overflows into error 6, `Null` propagates, `Empty` reads as 0 or
`""`.

The calling convention, the same for every function in the runtime:

- `env` (regional settings, limits, clock) is the **last** argument and optional; a session is
  an environment. Without it, en-US and the default limits apply.
- Arithmetic and logical operators take `strict` before `env`: true when no operand was declared
  Variant, which changes overflow and result types as VBA's static typing does.
- Comparisons take `compare` (`BINARY_COMPARE` or `TEXT_COMPARE`, the module's `Option Compare`)
  and `typed`.
- A function that reads or changes session state (`Rnd`, `Now`, `MsgBox`, `Environ`) takes the
  session **first**.
- The `$` forms of string functions end in `S` (`left` and `leftS`): they return a String and
  raise error 94 for Null.

::: code-group
<<< @/examples/values.ts [values.ts]
<<< @/examples/values.output.txt [output]
:::

`Split` coerces its numeric options before checking the strings. An empty delimiter returns a
one-element String array containing the entire source, including when the source is empty or
`limit` is zero. With a nonempty delimiter, a zero limit returns an empty array. An omitted
`compare` uses the module's setting; an explicit negative comparison mode is invalid.
The runtime supports binary and text comparison for an actual delimiter search.

The same rules seen from VBA, and what the module prints (the corpus cases `op_*` and `coerce_*`
check these rules against Excel):

::: tip Run the examples
Each VBA module on this page has a **Run Main** button: it runs the module in your browser, in a
Worker, with the same engine as the [playground](../playground). The documentation tests run
the same modules through the same engine, so what it prints is the output shown next to the code.
:::

<div class="pair">

<<< @/examples/vba/coercion.bas [coercion.bas]

<<< @/examples/vba/coercion.output.txt [what it prints]

</div>

## The copy-on-assign rule

Arrays and user-defined types are values in VBA: assigning one copies it. Objects are references:
`Set` shares them. In the runtime, every store (a variable cell, an array element, a record
field, `Collection.Add`) copies an array or record for you, so an executor never calls
`copyValue` itself, and a host that stores a value it received can keep it without aliasing the
macro's variable.

For a declared scalar array, `Let` converts the right-hand side to the element type before
evaluating the subscripts. A failed conversion therefore raises its own error and skips all
subscript expressions. A `Variant` holding an array evaluates subscripts before the right-hand side.

<div class="pair">

<<< @/examples/vba/copy-on-assign.bas [copy-on-assign.bas]

<<< @/examples/vba/copy-on-assign.output.txt [what it prints]

</div>

ByRef parameters are references (`Ref`: `get` and `set`) to the caller's variable. A property, an
expression or a parenthesised argument passed ByRef is a temporary copy, so writes do not reach
it, as in VBA.

Inside the procedure the parameter has its declared type. A late-bound call may pass a variable of
another type: `x As Long` given an Integer is a Long while the procedure runs, and the variable
takes the converted value when it returns (error 6 when it does not fit). In an early-bound call
that is the compile error "ByRef argument type mismatch", also for a Variant variable passed to a
parameter `As Object` or `As` a class.

Qualifying a variable with its standard module name still identifies the same storage, even when a
local variable hides the unqualified name. The same applies to typed array elements
(`State.items(1)`) and whole arrays (`State.items` or `State.items()`). In
`Call State.Bump(State.counter)` the parentheses delimit the argument list. An extra pair around
the [argument expression](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/byref-argument-type-mismatch)
forces a temporary.

In a blank workbook in desktop Excel 16.0.20625, the standard module `State` declared
`Public counter As Long` and `Public Sub Bump(ByRef n As Long)` with the body `n = n + 1`.
A second standard module, `Arithmetic`, set `State.counter = 1` and made these calls in order.

| Call from `Arithmetic`       | `State.counter` after the call |
| ---------------------------- | ------------------------------ |
| `State.Bump State.counter`   | 2                              |
| `State.Bump counter`         | 3                              |
| `State.Bump (State.counter)` | 3                              |

### Named arguments and ByRef

A call through an `Object` variable evaluates arguments in the order written.
A typed class or interface evaluates them in parameter declaration order.
A named argument can pass a local variable, module variable, typed array
element or whole array by reference. Parenthesising the argument expression
forces a temporary. A host implementing `VbaObject` still receives a map of
values for named arguments.

In a blank workbook in desktop Excel 16.0.20625, `Tweak` took `ByRef num As Long`
and two optional `ByVal` arguments, `amount` and `factor`, defaulting to 2 and 1.
It assigned `num = num * factor + amount` and returned `num`. Each trial below
started with `n = 3`. The helper `Mark` recorded its argument and returned it.

| Receiver declaration          | Call                                                  | Result | Final `n` | Order of `Mark` calls |
| ----------------------------- | ----------------------------------------------------- | ------ | --------- | --------------------- |
| `As Object`                   | `obj.Tweak(factor:=2, amount:=4, num:=n)`             | 10     | 10        | none                  |
| `As Object`                   | `obj.Tweak(num:=(n))`                                 | 5      | 3         | none                  |
| `As Object`                   | `obj.Tweak(factor:=Mark(9), amount:=Mark(6), num:=n)` | 33     | 33        | 9, 6                  |
| `As CalcWorker` or `As ICalc` | `obj.Tweak(factor:=Mark(9), amount:=Mark(6), num:=n)` | 33     | 33        | 6, 9                  |

## Err and On Error

Errors are thrown as `VbaRuntimeError` (number, description, source, help file and context),
which `On Error` handlers trap, or `VbaAbort` (a limit, a cancel, `End`), which they never trap.
The `Err` object of a run is an `ErrObject` on the session; `On Error GoTo`, `Resume`, `Resume
Next`, `Err.Raise`, `Err.Clear`, `Erl` and `Error(n)` behave as in VBA, including clearing `Err`
when a procedure with a handler exits.

<div class="pair">

<<< @/examples/vba/on-error.bas [on-error.bas]

<<< @/examples/vba/on-error.output.txt [what it prints]

</div>

`errorMessage(n)` gives the standard message for a number, `vbaNumberOf(hresult)` maps an
automation error to its VBA number, and `toVbaError(e)` turns anything a host threw into the
error a macro sees.

## Using the runtime directly

Nothing in the runtime evaluates code or keeps hidden state: everything a program shares lives in
the session you create with `createSession`. That makes it usable without the interpreter:

- formatting and converting values exactly as VBA does (`format`, `formatNumber`, `cDate`,
  `dateAdd`, `strConv`, financial functions);
- building arguments for `run` and reading results;
- implementing another executor, which is what a compiler to JavaScript does.

The [API reference](/api/runtime/) lists every function with its VBA name.

## Next

[What is supported](./compatibility) lists VBA's library as this runtime implements it, and the
known differences from Excel.
