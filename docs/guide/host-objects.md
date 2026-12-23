# Give macros your objects

This page shows how to let a macro work with your application's data: a spreadsheet's cells, a
document's paragraphs, a list of orders. You write the objects in TypeScript; the macro uses them
as if they were Excel's or Word's.

In Office, a macro reaches the application through its **object model**: `Application`,
`Worksheets`, `Range` and so on. Here there is no Office, so your application (the
[host](./glossary#host)) supplies those objects. Each one is a
[`VbaObject`](../api/runtime/interfaces/VbaObject): a plain object with a handful of methods the
interpreter calls when the macro reads a property, assigns one or calls a method. The
interpreter's own class instances and `Collection` use the same interface, so `Is`,
`TypeName`, `For Each` and events treat every object alike.

## What happens on one line

When a macro runs `Range("A1").Value = 5`, the interpreter turns it into calls on your objects:

<HostFlowDiagram />

That is the whole idea. The rest of this page covers the methods one by one, a helper that writes
them for you, and a worked spreadsheet.

::: warning Your objects run with your privileges
A host object is your code. Whatever it can do, a macro can make it do. Check arguments, bound the
work one call may do, and never expose a member that runs script, opens URLs or reads files on
the macro's behalf.
:::

## The protocol

| Member                           | Called for                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------------------ |
| `typeName()`                     | `TypeName(obj)`, and the prefix of document-module handlers (`Workbook` in `Workbook_Open`).     |
| `get(name, args, named?)`        | Reading a property or calling a function for its value: `obj.Name`, `obj.Item(1)`, `obj(1)`.     |
| `let(name, args, value, named?)` | `obj.Name(args) = value`.                                                                        |
| `set(name, args, value, named?)` | `Set obj.Name(args) = otherObject`.                                                              |
| `call(name, args, named?)`       | A method called as a statement (`obj.Save`), or a function whose result is discarded.            |
| `enumerate?()`                   | `For Each x In obj`; absent means error 438.                                                     |
| `connect?(sink)`                 | Subscribes a `WithEvents` variable to the object's events; returns the unsubscribe function.     |
| `identity?()`                    | What `Is` compares, when several wrappers stand for one underlying object.                       |
| `async?`                         | True when members may answer with a Promise (see [Asynchronous members](#asynchronous-members)). |

Names arrive as the macro wrote them: compare them case-insensitively. `name` is `""` for the
default member. Arguments are runtime `Value`s ([Values](./values)); named arguments
(`Find(What:="x")`) arrive in `named`, by lower-case name. An unknown member should raise error
438 (`noMember(name)` does), and a wrong kind of access error 383, 394 or 450, as Office does.

Here is a whole host object written by hand, without helpers:

::: code-group
<<< @/examples/host-raw.ts [host-raw.ts]
<<< @/examples/host-raw.output.txt [output]
:::

## The hostClass helper

Writing `switch` statements by hand gets old quickly. `hostClass(definition)` takes a table of members
and returns a factory `(state) => VbaObject`:

- each member may have `get`, `let`, `set` and `call` (a member with only `get` also answers
  calls, as a Function called as a statement does);
- `params` lists the parameter names in order, so named arguments are placed for you (error 448
  for an unknown name, 446 when the member takes none);
- `defaultMember` names the member `obj(1)` and `obj = x` go to;
- `enumerate`, `identity` and `connect` work as in the protocol, with the state passed in;
- unknown members raise 438, and a member read that has only `let` raises 394 (and the other way
  round, 383).

The `state` is yours: a model object, a row in a store, a handle into another thread.

## Default members

A **default member** is the property VBA uses when you name an object without saying which
property you mean. VBA reads and writes an object's default member when an object stands where a value is expected:
`x = Range("A1")` reads `Value`, `Range("A1") = 5` writes it, and `Worksheets("Data")` is
`Worksheets.Item("Data")`. The interpreter asks for the default member with the name `""`, which
`hostClass` maps to `defaultMember`.

A Let (an assignment without `Set`) of an object reads its default member once, as Excel does:
`v = Range("A1")` stores what `Value` returns, and if that is itself an object, a Variant keeps
the object while a typed variable converts it in turn. Your member's `let` receives the same
value a variable would store. When your object is the target (`x = 5` where `x` holds it), its
default member's `let` is called; if that member has only a `get` (error 383) and returns an
object, the value goes to that object's default member instead. The runtime's `letValue`,
`letDefault`, `letMember` and `hostLet` implement these rules for both executors.

One case needs care. A member without parameters that returns a collection can be called with
arguments: `Worksheets("Data")` arrives as `get('Worksheets', ["Data"])` on the global object, in
one call. Office's object models apply such extra arguments to the result's default member, and
yours should too (the worked example below shows how).

## Enumeration

To let a macro loop over your object with `For Each`, give it `enumerate()`. It returns an
iterable (or async iterable) of values; return a fresh iterator per call, and the loop takes the
items one by one.

## Globals, the global object and document objects

There are three ways to put host objects in reach of the code:

- **`globals`**: objects by name, like `Application` or `ThisWorkbook`. The names become known
  to the binder, so `Application.Name` binds to a host global, not an undeclared variable.
- **`globalObject`**: one object whose members resolve as unqualified names. Excel's `Range`,
  `Cells`, `ActiveSheet` and `Worksheets` work that way. Names declared in the project and VBA's
  own library come first; any other undeclared name is looked up on this object when the code
  runs (and error 438 there reads as an undeclared variable).
- **`documentObjects`**: the host object each document module extends. Inside `ThisWorkbook` or
  `Sheet1`, `Me` is that object, its members resolve unqualified before the global object's, and
  the module's public procedures are reachable from elsewhere as `Sheet1.Foo`. Its `typeName()`
  is the prefix of the module's event handlers.

## A worked example: a small spreadsheet

The object model below has a workbook of sheets, `Range` and `Cells` with `Value` as the default
member, a `Worksheets` collection that `For Each` can walk, sheet identity for `Is`, and a
document module per sheet.

::: code-group
<<< @/examples/lib/spreadsheet.ts [lib/spreadsheet.ts]
:::

And a macro that uses it, plus a `Worksheet_Change` event fired by the host when the user edits
a cell:

::: code-group
<<< @/examples/spreadsheet.ts [spreadsheet.ts]
<<< @/examples/spreadsheet.output.txt [output]
:::

Things to notice:

- `Cells(i, 1) = i * i` writes through the default member, and `total + Cells(i, 1)` reads it.
- `ws Is ActiveSheet` is true for the active sheet although the two wrappers are different
  JavaScript objects, because `identity` returns the sheet.
- The host fires `Worksheet_Change` after its own change, outside any run. An event raised
  synchronously from inside a running macro (a member the macro called) runs inside that run, as
  in Office; one raised while the run waits on a Promise from your object waits its turn.

## Lazy UserForm initialization

The interpreter's optional `lazyUserForms` list names document modules backed by
`documentObjects` of type `UserForm`. Supply the names case-insensitively. The host still
provides the controls, methods and display logic. Ordinary documents and unlisted forms
keep their existing event behavior.

Loading the program or listing procedures runs no form code. The first use of a selected
form runs its [`UserForm_Initialize` handler](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/initialize-event)
before the caller can display it, read or write a property, or invoke a document procedure.
Access through a global alias of the same host object works too. The initializer shares the
accessing run's cancellation and execution limits. The caller waits for asynchronous host
operations. References to the form inside its own initializer use the current instance.

An explicit `Initialize` event also counts as first use. Initialization runs once until a
successful `Unload`, `reset()` or VBA `End`. If the handler fails, the error propagates to
the caller and the next access retries initialization. Host-side changes already made by
the handler remain the host's responsibility.

### Loading and unloading a form

With a selected document form, [`Load MainForm`](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/load-statement)
initializes the form without displaying it. Repeated loads keep its state. The host's
`Hide` method also keeps it loaded. Declared procedures and named globals still take
precedence over the statement names.

For [`Unload MainForm` or `Unload Me`](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/unload-statement),
supply `unloadUserForm(module, form)` in the interpreter options. The callback receives
the document module's name and its exact host object. An unselected or ambiguous object
and a missing callback raise error 445. The interpreter never calls an arbitrary object's
`Unload` member.

1. The interpreter calls [`UserForm_QueryClose`](https://learn.microsoft.com/en-us/office/vba/language/reference/user-interface-help/queryclose-event)
   if present, with a writable Integer `Cancel` of 0 and Integer `CloseMode` of 1
   (`vbFormCode`). A nonzero `Cancel` leaves the form loaded and skips the host callback.
2. The callback closes the display, finishes any modal interaction, restores the host's
   initial control state and returns whether the form was visible. It can return a
   `boolean` or a `Promise<boolean>`. A failed close leaves the interpreter state loaded.
3. A `true` result causes the interpreter to raise `UserForm_Deactivate` once. Do not
   also queue a host event for that close. The interpreter then releases the form's
   module variables and Static locals, even if the handler fails. The next access by
   document name initializes it again. Other modules keep their state.

This models one host-owned default object per selected document. The host retains that
object across unloads. The interpreter does not infer a final reference release or
synthesize `UserForm_Terminate`.

## Form modules

A module of kind `form` is a class with a default instance: `UserForm1.Show`, `New UserForm1`,
`Load`, `Unload Me`, variables `As UserForm1` and `TypeOf f Is UserForm` all
work. Supply `createUserForm(module, form)` to give each instance the host object behind it, with
`Show`, `Hide`, `Caption` and the controls; the module's own members come first, then the host
object's. Return `undefined` for a form without one, whose `Show` raises 438. It may return a
Promise.

- `UserForm_Initialize` runs when the instance is created or first used, and
  `UserForm_Terminate` when its last reference goes.
- `Unload` runs `UserForm_QueryClose`, then the `unloadUserForm` callback above. The next use of the
  default instance creates a new one.
- `UserForms` holds the loaded instances, counted from 0, with `Count`, `Item`, `Add` and `For Each`.
  Give `globals.UserForms` to use your own.
- A modal `Show` returns a Promise that settles when the form closes. Events you raise meanwhile
  (a button's `Click`) run inside the waiting procedure, as they do in Office.

::: code-group
<<< @/examples/form-module.ts [form-module.ts]
<<< @/examples/form-module.output.txt [output]
:::

## Events

Office objects raise events: a workbook opens, a cell changes. A macro listens with a
`WithEvents` variable or a handler in a document module (`Worksheet_Change`). An object that
raises events implements `connect(sink)`. When the macro stores the object in a
`WithEvents` variable, the interpreter connects a sink; replacing the object disconnects it. To
raise an event, the host calls `sink.fire(source, event, args)` for every sink, which
`EventHub` does for you. Arguments are references (`tempRef(value)`), so the handler's
`Cancel = True` is visible to the host after `raise` resolves.

::: code-group
<<< @/examples/host-events.ts [host-events.ts]
<<< @/examples/host-events.output.txt [output]
:::

## Asynchronous members

Any member may answer with a Promise: an object model behind a Worker boundary, a dialog, a
database lookup. Mark such an object `async: true`. The interpreter awaits the answer and
carries on, also where a macro only names the object and VBA reads its default member: an
operator, a condition, a library function (`Len(cell)`). Your own calls of the runtime's
functions are synchronous: they refuse an async object before calling it, so a member's side
effects never run twice or half way. Resolve it first with `resolveDefault`.

::: code-group
<<< @/examples/host-async.ts [host-async.ts]
<<< @/examples/host-async.output.txt [output]
:::

What it costs: a procedure that never meets a Promise runs on a synchronous fast path and
allocates none. The first Promise moves the rest of that activation, and its callers, onto an
asynchronous path. The repository's benchmark (`bun run bench`) measures the difference: a call
to an asynchronous member costs several times a synchronous one, so keep hot members
synchronous where you can, and make only the slow ones asynchronous. Every wait on a host
Promise is also bounded by the run's time limit and its abort signal.

### Calling back after an await

While a macro waits on a member's Promise, other calls into the program queue behind that macro.
A call the member itself makes before its first `await` runs inside the macro's run. After an
`await` JavaScript no longer says who is calling, so the member says it: `program.reentry()`,
taken before the first `await`, returns a function that runs work inside that run.

::: code-group
<<< @/examples/host-reentry.ts [host-reentry.ts]
<<< @/examples/host-reentry.output.txt [output]
:::

The work may be `run`, `fireEvent` or a member of an object the program made, and it counts
against the limits of the run. `reset()` answers at once there, and the program is reset when the
run has ended. An error reaches the member; `End`, `Stop` or a limit that leaves
the work also ends the run. When the run is over, the function rejects with a
[`VbaCallbackError`](../api/exec/interfaces/VbaCallbackError).

With `nodePlatform` this is automatic: its `asyncContext` (Node's `AsyncLocalStorage`) follows
the member through its awaits, so a plain `program.run` is recognised. Your own platform can pass
`asyncContext` too, where the engine has one. Browsers have none yet, so use `reentry()` there.

::: warning
Without either of them, a member that awaits `run` after another `await` waits for itself until
the time limit stops the run.
:::

## Returning objects to the host

A Function may return an object, including an instance of a class module. It arrives as a
`VbaObject` and the host can call its members through the same protocol (`get`, `let`, `call`),
which is how a host calls back into VBA classes.

A call like that made outside a run becomes a run of its own, with the same limits and cancel
signal, queued behind any run in progress. If it fails, the host gets a
[`VbaCallbackError`](../api/exec/interfaces/VbaCallbackError) whose `result` says how.

A member the macro is waiting on calls back as described in
[Calling back after an await](#calling-back-after-an-await).

## Next

Your objects are only half of safety. [Keep untrusted macros safe](./security) covers limits,
cancelling and running macros in a Worker.
