# Architecture

`vba-interpreter` turns VBA source into running code without `eval`. It is built in layers; each
directory of `src/` is one layer and may import only the layers below it.
`bun run check:layers` (`scripts/check-layers.mjs`) enforces the rule and the absence of import
cycles.

```
                    index.ts  (package root: createInterpreter + the contract)
                        |
        conformance   interp          (vba-to-js, a private compiler, sits here too)
              \       /    \
               exec   semantic
              /    \     |
        runtime     lang-+
```

| Layer         | Subpath                     | Knows                                                       |
| ------------- | --------------------------- | ----------------------------------------------------------- |
| `numeric`     | Internal                    | Bounded arithmetic shared by constant folding and typed Double expressions. No syntax or VBA values. |
| `lang`        | `vba-interpreter/lang`      | Text only: lexer, conditional compilation, parser, AST.     |
| `runtime`     | `vba-interpreter/runtime`   | Values only: types, coercions, operators, `Err`, library, host object protocol. No syntax. |
| `semantic`    | `vba-interpreter/semantic`  | The AST bound into symbols, scopes, static types and call sites. No values. |
| `exec`        | `vba-interpreter/exec`      | The executor contract: `VbaProgram`, `VbaRunResult`, limits. Types only. |
| `interp`      | `vba-interpreter/interp`    | The tree-walking executor over the bound model.             |
| `node`        | `vba-interpreter/node`      | The Node and Bun platform. A leaf: no other layer imports it. |
| `browser`     | `vba-interpreter/browser`   | The web page platform. A leaf: no other layer imports it.   |
| `conformance` | (test helper, not shipped)  | The Excel-captured corpus and `runConformance(compile)`.   |

The `semantic` and `runtime` layers share the dependency-free `numeric` layer.
The semantic helper `doubleExpression(model, expression)` returns a plan for
connected typed Double operations. Executors evaluate its leaves in order
and use `extendedDouble`, `negateDouble` and `intrinsicDouble` for the intermediate
results. `finishDouble` returns the number at the end of the expression.
The plan keeps storage reads and user procedure calls as separate operands.

Runtime value operations stay plain functions (`add(a, b, strict, env)`); stateful parts are
classes with their dependencies passed in.

## From source to execution

1. **Parse** (`lang`). `parseModule(source, options)` runs the lexer, conditional compilation and
   parser, and returns the AST (`src/lang/README.md`) with diagnostics.
2. **Bind** (`semantic`). `bindProgram(modules, options)` builds a `BoundProgram`:
   - `ModuleDeclarer` collects every module's members into `BoundModule`s (variables, constants,
     enums, UDTs, events, `Declare`s, procedures grouped into `PropertyGroup`s), and
     `TypeResolver` resolves declared types into `StaticType`s.
   - `StatementBinder` and `ExpressionBinder` walk each procedure with a `BindContext` and a
     `ScopeChain` (procedure, module, project, library, host globals). Every name gets a
     `Binding` (`variable`, `procedure`, `libraryFunction`, `dynamic`, ...), every call or index a
     `Invocation` with its `CallSite` (arguments matched to parameters, ByRef or temporary), every
     expression a static type, every `With` member its block.
   - Compile errors go to the `DiagnosticSink` in the editor's wording (`SEMANTIC_MESSAGES`).
   The binder decides everything that does not depend on run-time values, once, for every
   executor.
3. **Execute** (`interp`). `createInterpreter(options)` returns an `Interpreter` (`VbaProgram`):
   - `InterpreterCore` implements `Services`, the one interface compiled code and objects see:
     module state, compiled procedures and the session (`createSession` of the runtime, which is
     also the runtime's `VbaEnv`). It delegates calls to `ProcedureInvoker` (`invoke.ts`:
     parameters, locals, Statics, the frame and what leaving it releases), constants, enum
     members and UDT types to `DeclaredValues`, and `New`, default instances and interface
     casts to `ObjectFactory` (`objects/factory.ts`).
   - On first call a procedure is compiled (`compile/procedure.ts`) into a `CompiledProcedure`:
     a flat list of `Instr`s, each a closure `(frame) => next pc | undefined`, built by
     `StatementCompiler` with a `CodeBuilder` (labels, loops, jumps); expressions compile through
     `ExpressionCompiler` into closures `(frame) => Value | Promise<Value>`.
   - `execute(frame)` (`executor.ts`) runs the instructions in a synchronous loop. When an
     instruction answers with a Promise (an async host), the rest of that activation continues in
     `continueAsync`, and its callers see a Promise in turn. Code that never touches an async host
     never allocates a Promise.
   - What is certain when a statement is compiled is not asked again at each step: a variable that
     is always the activation's own `ScalarCell` (`ownScalar`) is read and stored in its slot, and
     two whole numbers are added or compared in `whole-ops.ts`, which leaves any other operands to
     the runtime's operator. An activation makes only the lists its call needs.
   - Errors go to the frame's `ErrorHandlerState` (On Error, Resume, Erl); unhandled ones leave
     the frame. `LimitGuard` counts steps, checks the clock and the signal every 2048 steps,
     tracks call depth (error 28), and bounds every wait on a host Promise.
   - Variables live in storage cells (`storage.ts`: `VariantCell`, `ScalarCell` with Let
     coercion, `FixedStringCell`, `ObjectCell`, `ArrayCell`, `UdtCell`, element and field refs),
     so ByRef is passing the cell. They implement the runtime's `Ref` but are not the runtime's
     `Cell` (`runtime/ref.ts`): the runtime cells are the host-facing, uncounted ByRef cells both
     executors and hosts share (`elemRef`, `fieldRef`, `refOf`, `tempRef`), while the storage
     cells count object references, cast to a declared interface and create `As New` objects,
     which needs the interpreter's run. Unifying the two would put executor state into the
     runtime, so they stay apart.
   - Class modules become `ClassInstance`s (`objects/`), which implement the runtime's
     `VbaObject` so hosts and `Is` see them like any object; `InterfaceView` gives the
     `Implements` view; `lifetime.ts` counts references for `Class_Terminate`. A Collection
     or Dictionary is a `CountingStore` (`runtime/counting-store.ts`): it counts the references
     it holds and releases them when it is dropped itself. Arrays and records are `Holder`s
     (`runtime/holder.ts`): each counts the places that store it and holds a reference to what is
     in it from the first `retain` to the last `release`, so a place retains and releases any
     value the same way. Slots change through `put`, which keeps the count. Only what goes to a
     host or to JavaScript is `escape`d, and is then never terminated.
     An operand already evaluated has no place yet: `compile/held.ts` holds it, and the object
     of a call, while a later argument or value runs code that could drop its last reference,
     the default member of an object included (`settle-parameters.ts` for typed parameters).
     What Office reads after a call (`compile/deferred.ts`), runs before a statement
     (`compile/ahead.ts`) or locks (`compile/locked.ts`) is decided when the statement is compiled.
   - A host may answer later. `RunContext.answer` marks its Promise as the run's wait, so what
     an instruction does after it (an event, a default member, a run the host starts) joins the
     run instead of queueing behind it. A place that may be `As New` is read with `read`
     (`storage.ts`), which waits for its `Class_Initialize`; `Ref.get` cannot.
     Once a run is over (`LimitGuard.checkEnded`), an answer that comes after all runs nothing.

## Where to add things

- **A library function** (`Left`, `DateAdd`, ...): implement it in `src/runtime/` as a plain
  function taking `env: VbaEnv` last, export it from `src/runtime/index.ts`, and add its entry to
  `src/semantic/library/functions.ts` (`fn` or `twin` with the runtime export's name, the calling
  convention and parameter names). Both executors pick it up from the table; no executor change
  is needed unless the convention is `special`.
- **A library constant**: `src/semantic/library/constants.ts`.
- **A statement**: the parser node in `src/lang`; its binding in the `HANDLERS` table of
  `src/semantic/bind/statements.ts` (or `JUMP_HANDLERS` in `bind/jumps.ts` for one that moves
  control: bind its expressions and targets, report compile errors);
  its code in the interpreter's handler tables (`compile/simple.ts`, `compile/control.ts` or
  `compile/flow.ts`), each a function `(compiler, statement) => void` that emits instructions.
  The `StatementHandlers` type makes a missing handler a type error.
- **An expression kind**: the parser node, `ExpressionBinder` (its type and bindings), and the
  `HANDLERS` table of `src/interp/compile/expressions.ts`.
- **A compile error**: a `SemanticDiagnosticCode` with its message in
  `src/semantic/diagnostics.ts` (and its run-time number in `SEMANTIC_ERROR_NUMBERS` when an
  executor raises it on reaching the code).
- **A behaviour to pin down**: a case in `src/conformance/cases/` captured from Excel
  (`capture-excel.ps1`), which every executor then runs.
