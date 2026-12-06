# Conformance corpus

This page explains how the library is checked against real Excel, and how to check your own
executor the same way.

A **conformance corpus** is a set of small macros together with the output Excel produced for
each. The corpus pins down how VBA behaves where the specification is silent or easy to misread, with
Excel as the reference. Every executor runs the same cases and must produce the same output.

<!--@include: ../_generated/corpus-status.md-->

## The format

The corpus lives in `src/conformance/` of the repository (it is a test helper, not part of the
published package):

- `cases/<name>.bas` is the standard module `Conformance`, with a `Sub Main` or a
  `Function Main`. It reports through the harness (`harness/Harness.bas`): `Out a, b, ...`
  writes one line of its items formatted with `Fmt` (`Empty`, `Null` and `Nothing` by name,
  `<TypeName>` for an object, `[a,b,c]` for an array). The same harness runs in Excel and in
  every executor; only the sink behind it differs.
- `cases/<name>.<Module>.bas` and `cases/<name>.<Class>.cls` are extra modules of the case, in
  exported format.
- `cases/<name>.expected.json` is what Excel did:
  `{ "output": [lines], "result": "TypeName:value" or null, "error": { number, description } or
  null, "ended": true when End stopped the program }`. A `Function Main`'s result is shown with
  `Harness.Show`, as its type name and value.
- `capture-info.json` records the capture machine: Excel version, culture, short date and time
  formats, decimal symbol and date.

A case passes when output, result, error and `ended` all equal the captured ones.

## The cases

<!--@include: ../_generated/corpus-cases.md-->

## Capturing expected results from Excel

`src/conformance/capture-excel.ps1` (Windows, real Excel) captures through Excel's documented
COM automation only. For each case it adds a new, unsaved workbook, imports the case's modules
and the harness with `VBProject.VBComponents.Import`, runs `Main` with `Application.Run`, and
reads the output back from the first worksheet, so output survives an `End` statement. Nothing
inside Office is inspected, disassembled or hooked.

```powershell
powershell -ExecutionPolicy Bypass -File src/conformance/capture-excel.ps1 -Case my_new_case
```

It needs "Trust access to the VBA project object model" enabled in Excel's Trust Center. The
script never changes that setting: it stops with a message when access is not trusted.
Expected files are regenerated, never edited by hand.

## Adding a case

1. Write `cases/<name>.bas` with a `Main` that prints what it observes through the harness.
   Keep each case about one behaviour, and name it with its group prefix (`op_`, `coerce_`,
   `stmt_`, ...).
2. Capture it from Excel with the script above.
3. Run the tests. If the interpreter disagrees, either fix it or, when the fix belongs elsewhere,
   add the case to `KNOWN_GAPS` in `src/interp/conformance.test.ts` with the reason. That list is
   what the [Compatibility](./compatibility#known-gaps) page shows.

## Running the corpus against your own executor

`runConformance(compile, { names?, overrides? })` runs the corpus through any `CompileVba` and
returns one outcome per case: `pass`, the `expected` result and what the executor `actual`ly did
(with its compile diagnostics). In a checkout of the repository:

::: code-group
<<< @/examples/conformance.ts [conformance.ts]
<<< @/examples/conformance.output.txt [output]
:::

The runner supplies the capture machine's regional settings (`CAPTURE_LOCALE`), so the results
do not depend on where the tests run. `loadConformanceCases` and `runConformanceCase` give
finer control, for example to run each case as its own test, as `src/interp/conformance.test.ts`
does.

## Next

[Architecture](../architecture) shows how the layers of the library fit together inside.
