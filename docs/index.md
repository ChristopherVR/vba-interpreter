---
layout: home

hero:
  name: vba-interpreter
  text: VBA macros, parsed and run in a sandbox
  tagline: A TypeScript library with the MS-VBAL parser, VBA's runtime and a tree-walking interpreter. No eval, no file system, no network, bounded in time and memory.
  actions:
    - theme: brand
      text: Get started
      link: /guide/getting-started
    - theme: alt
      text: What it is
      link: /guide/introduction
    - theme: alt
      text: API reference
      link: /api/

features:
  - title: Parse
    details: Lexer, conditional compilation and parser for the MS-VBAL specification. A typed syntax tree with spans, error recovery, highlighting tokens, and a macro listing that flags code which runs without a click.
    link: /guide/parsing
  - title: Run
    details: createInterpreter runs macro source from standard, class and document modules, with events, error handling and module state, behind one executor contract.
    link: /guide/running
  - title: Bring your object model
    details: Hosts expose Range, Document or anything else through a five-method protocol. Members may answer asynchronously, so an object model can live behind a Worker.
    link: /guide/host-objects
  - title: Safe by default
    details: Step, time, call depth, string, array and collection limits with safe defaults, cancellation, and honest errors for Declare, CreateObject, Shell and file I/O.
    link: /guide/security
  - title: Checked against Excel
    details: A corpus of macros whose expected output was captured from real Excel through its documented COM automation, plus thousands of runtime values.
    link: /guide/compatibility
  - title: One runtime, two executors
    details: The runtime and the semantic model are shared contracts, so a compiler to JavaScript and this interpreter run the same library and pass the same corpus.
    link: /guide/executor-contract
---
