# The semantic layer

This page is for people building tools on top of VBA code: editors, linters, refactoring tools,
compilers. It explains the model that says what every name in a project means.

`vba-interpreter/semantic` binds a parsed project into one model: what every name refers to, the
static type of every expression, how every call's arguments match the parameters, and the
compile errors the VBA editor would report. It sits between the parser and any executor, and it
is useful on its own to tool builders: go-to-definition, find references, hover types, lint rules
and compilers all start from it.

It depends only on `lang` and the internal `numeric` arithmetic. It knows nothing about
values, so binding never runs code.

## bindProgram

`bindProgram(modules, options?)` parses each module and binds the whole project. It never throws
on bad code. Options say what the host provides, since that changes how names bind:

- `globals`: names of host objects (`Application`, `ThisWorkbook`);
- `globalObject`: true when unqualified names may resolve on a host object at run time;
- `documentObjects`: document modules that extend a host object;
- `constants`: `#Const` values; `parse`: parser limits and the current year.

::: code-group
<<< @/examples/semantic.ts [semantic.ts]
<<< @/examples/semantic.output.txt [output]
:::

## The model

- `BoundProgram`: the modules and diagnostics, and lookups keyed by syntax tree node:
  `binding(node)`, `invocation(node)`, `withBlock(node)`, `typeOf(node)`, plus
  `module(name)` and `findGroup('Module1.Foo')`.
- `Diagnostic`: a compile error as the VBA editor reports it, with a stable `code`. Besides
  undeclared names and wrong arguments it covers assigning to a constant or a whole array, the
  control variable of `For Each`, a record put in a Variant, a missing `Implements` member and what
  an object module may not declare `Public`. Only what the declared types make certain is reported;
  the rest is left to run time.
- `BoundModule`: one module's options (`Option Base`, `Compare`, `Explicit`, `Private Module`),
  variables, constants, enums, user-defined types, events, `Declare`s, procedures grouped by name,
  `Implements`, default member and `WithEvents` handlers, and whether it has compile errors.
- `BoundProcedure`: parameters, result slot, locals, `Static` locals, constants, labels, `With`
  blocks and `ProcedureFacts` (what the body uses, so an executor can skip work). Each Property
  accessor is its own procedure; a `PropertyGroup` holds the Sub or Function of a name, or its
  Get, Let and Set.

## Bindings

Every `Name`, `Me`, member access, `!` access and call has a `Binding` whose `kind` says what it
is: a `variable`, `param`, `implicit` local or a Function's own `result`; a `const`, `enum` or
`enumMember`; a project `procedure` or a `declare`; a `libraryFunction`, `libraryConstant` or
`libraryObject` (`Err`, `Debug`, `VBA`) and their members; a `module`, `class`, `me`,
`hostGlobal` or `documentObject`; a `udtField`; or `dynamic` and `member` when only the run can
decide (a member of an object typed `Object` or `Variant`, a name resolved on the global object).
`unresolved` carries the error to raise when the code is reached. Every call or index has an
`Invocation`, and a call's `CallSite` matches arguments to parameters and says which are passed
ByRef and which as temporaries. The [API reference](/api/semantic/#binding) has
every variant.

Executors switch on these kinds and never resolve names themselves, which is what keeps the
interpreter and a compiler in agreement.

## Static types

`StaticType` is `variant`, `scalar` (with the VBA type name), `object` (with a class or host type
name when known), `udt` or `array`. `typeOf(node)` is Variant when nothing more is known.

## Compile errors

Diagnostics come in the editor's wording, from `SEMANTIC_MESSAGES`: `Variable not defined`,
`Sub or Function not defined`, `Duplicate declaration in current scope`, `Label not defined`,
`Argument not optional`, `Wrong number of arguments or invalid property assignment`, `Exit Function
not allowed in Sub or Property` and more. `SEMANTIC_ERROR_NUMBERS` gives the run-time error
number an executor raises for the ones that VBA reports only when the code is reached.

## The library catalogue

`LIBRARY_FUNCTIONS` and `LIBRARY_CONSTANTS` describe VBA's standard library as the binder sees
it: each function's parameters (for named arguments), result type, the runtime export that
implements it and how to call it. `libraryEntry(name)` looks a name up case-insensitively.
[Compatibility](./compatibility#library-functions) lists them.

## Next

[The executor contract](./executor-contract) is what an alternative way of running VBA, such as a
compiler, must implement.
