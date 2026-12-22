// What compiling one procedure (or one module's constant expressions) needs: the bound program's
// tables, the module and procedure being compiled, and the interpreter's services.
import type { Expression, Statement, ReDimClause } from '../../lang/index';
import type {
	Binding,
	BoundModule,
	BoundProcedure,
	BoundProgram,
	Invocation,
	StaticType,
	WithBlock,
} from '../../semantic/index';
import type { Services } from '../services';
import type { CellFactories } from './cells';
import type { ConstEvaluator } from './const-eval';

export class CompileContext {
	readonly program: BoundProgram;

	constructor(
		readonly services: Services,
		readonly module: BoundModule,
		readonly procedure: BoundProcedure | null,
		readonly consts: ConstEvaluator,
		readonly cells: CellFactories,
	) {
		this.program = services.program;
	}

	binding(e: Expression): Binding | undefined {
		return this.program.binding(e);
	}

	invocation(n: Expression | Statement): Invocation | undefined {
		return this.program.invocation(n);
	}

	typeOf(e: Expression): StaticType {
		return this.program.typeOf(e);
	}

	redimType(clause: ReDimClause): StaticType | undefined {
		return this.program.redimType(clause);
	}

	withBlock(e: Expression): WithBlock | undefined {
		return this.program.withBlock(e);
	}

	get compareText(): boolean {
		return this.module.options.compareText;
	}
}
