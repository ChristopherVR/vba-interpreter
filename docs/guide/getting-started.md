# Your first macro

In five minutes you will install the library, list the macros in a piece of VBA code, and run
one of them with an object of your own.

## 1. Install

```sh
npm install vba-interpreter
```

It works in Node 22 or later, Bun and modern browsers (in a page or a Web Worker). It has no
dependencies and ships its TypeScript types.

## 2. List the macros in a module

A **module** is one file of VBA code, like `Module1` in the VBA editor. `parseModule` reads its
text and reports problems; `listProcedures` says which procedures the Macros dialog would offer,
and which run by themselves.

::: code-group
<<< @/examples/quick-parse.ts [quick-parse.ts]
<<< @/examples/quick-parse.output.txt [output]
:::

`Auto_Open` is flagged because Excel runs a procedure with that name when the workbook opens.
`Helper` is not a macro because it is `Private`, and `Twice` is not one because it takes an
argument.

::: tip
VBA stores source with Windows line ends (`\r\n`). Plain `\n` works too.
:::

## 3. Run a macro

`createInterpreter` takes the modules of a project and returns a program you can run. Here the
macro talks to a `Greeter` object written in TypeScript, and the `Debug.Print` output is
collected in an array.

::: code-group
<<< @/examples/quick-run.ts [quick-run.ts]
<<< @/examples/quick-run.output.txt [output]
:::

What happened:

- `globals` made the `Greeter` object visible to the macro by name.
- `hostClass` built that object from a table of members. Names match without regard to case, as
  in VBA, so `Greeter.name` would work too.
- `Debug.Print` sent each printed line to `session.debug.print`. Numbers get a space before them
  for the sign and one after, exactly as in the VBA editor's Immediate window.
- `limits.maxMillis` capped the run at two seconds. Every limit has a safe default.

`run` never throws because of what the macro does. It resolves to a result whose `status` says
how the run ended: `completed`, a run-time error, a limit, and so on
([Running macros](./running#results-and-errors) lists them).

## 4. Try it without installing

The [playground](../playground) runs the same library in your browser. Edit a macro, run it and
watch the sheet and the Immediate pane change.

## Next

[Give macros your objects](./host-objects) builds a small spreadsheet that a macro can read and
write with `Range("A1").Value`.
