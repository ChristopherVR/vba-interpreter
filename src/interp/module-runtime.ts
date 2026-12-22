// Per-module compile support: the module-level expression compiler (for constant expressions),
// its constant evaluator and storage factories, and the factories of the module's variables.
import type { AssignmentStatement } from '../lang/index';
import type { Ref } from '../runtime/index';
import type { BoundModule, BoundProcedure, VariableSymbol } from '../semantic/index';
import { CellFactories } from './compile/cells';
import { CompileContext } from './compile/context';
import { ConstEvaluator } from './compile/const-eval';
import { ExpressionCompiler } from './compile/expressions';
import { compileProcedure } from './compile/procedure';
import { assignment } from './compile/stores';
import type { CompiledProcedure, Eval } from './compile/types';
import { Frame } from './frame';
import { WithEventsCell, handlerSink } from './objects/events';
import type { ClassInstance } from './objects/class-instance';
import type { Services } from './services';

export class ModuleRuntime {
	readonly consts: ConstEvaluator;
	readonly cells: CellFactories;
	readonly ctx: CompileContext;
	private readonly compiler: ExpressionCompiler;
	private factories: (() => Ref)[] | null = null;

	constructor(
		private readonly services: Services,
		readonly module: BoundModule,
	) {
		this.consts = new ConstEvaluator((e) => {
			const ev = this.compiler.value(e);
			return ev(this.constFrame());
		}, services.session);
		this.cells = new CellFactories(services, this.consts);
		this.ctx = new CompileContext(services, module, null, this.consts, this.cells);
		this.compiler = new ExpressionCompiler(this.ctx);
	}

	/** A frame without a procedure, for constant expressions. */
	private constFrame(): Frame {
		return new Frame(EMPTY_CODE, this.services.activeRun(), [], null, null, []);
	}

	compile(p: BoundProcedure): CompiledProcedure {
		return compileProcedure(
			new CompileContext(this.services, this.module, p, this.consts, this.cells),
		);
	}

	/** A debugger's watch (`kind` value: the statement's right-hand side) or assignment. */
	watch(p: BoundProcedure, s: AssignmentStatement, kind: 'value' | 'assign'): Eval {
		const ctx = new CompileContext(this.services, this.module, p, this.consts, this.cells);
		const x = new ExpressionCompiler(ctx);
		return kind === 'value' ? x.value(s.value) : assignment(x, s);
	}

	/** A fresh variable of the module (or of an instance, for a class), with its events connected. */
	variable(v: VariableSymbol, owner: ClassInstance | null): Ref {
		if (v.withEvents) {
			const handlers = this.module.eventHandlers.get(v.name.toLowerCase()) ?? new Map();
			return new WithEventsCell(
				this.services.castObject(v.type),
				handlerSink(this.services, handlers, owner),
				this.services.connections,
			);
		}
		return this.factory(v)();
	}

	private factory(v: VariableSymbol): () => Ref {
		this.factories ??= this.module.variables.map((s) =>
			this.cells.make(s.type, { bounds: s.bounds, isNew: s.isNew, base: this.module.options.base }),
		);
		return this.factories[v.slot] as () => Ref;
	}

	/** Every variable of the module, for its module state or a new instance. */
	variables(owner: ClassInstance | null): Ref[] {
		return this.module.variables.map((v) => this.variable(v, owner));
	}
}

const EMPTY_CODE = {
	bound: null,
	code: [],
	locals: [],
	statics: [],
	result: null,
	params: [],
} as unknown as CompiledProcedure;
