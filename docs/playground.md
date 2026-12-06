---
title: Playground
description: Write VBA in the browser and run it with vba-interpreter, with no server and no eval.
outline: false
aside: false
editLink: false
---

# Playground

Type VBA (or pick an example), choose a macro and press **Run**. The macro runs in your browser, inside a Web Worker,
against a one-sheet workbook: `Range` and `Cells` write to the sheet, `Debug.Print` writes to the
Immediate pane, and `MsgBox` and `InputBox` ask you.

<ClientOnly>
  <VbaPlayground />
</ClientOnly>

## What is going on

- The page sends your module to a Worker. The Worker parses it, lists its macros and colours the
  code with the library's own highlighter.
- **Run** creates a fresh interpreter with the small spreadsheet from
  [Give macros your objects](./guide/host-objects#a-worked-example-a-small-spreadsheet) as its
  global object, and runs the macro you picked.
- **Example** loads one of the guide's VBA examples. They are the same modules the
  documentation tests run, so their output here is the output the guide shows.
- **Inspect** shows what the library sees in your code: the parse tree from `parseModule`, the
  diagnostics with their codes, and the tokens from `tokenizeForHighlight`. The bar under the
  buttons counts the steps and the time of the last run.
- **Share link** puts your code in the address, after the `#`. Browsers never send that part to
  a server, so a link is the whole program and nothing is stored anywhere. The **Open in
  playground** links under the guide's examples work the same way.
- **Stop** terminates the Worker. That always works, even for a loop that never yields, which
  is why [untrusted macros belong in a Worker](./guide/security#running-in-a-worker).

The playground's engine is tested with the rest of the documentation, so what you see here is
what the library does.
