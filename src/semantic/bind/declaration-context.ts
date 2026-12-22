// What the declaration checks share: the module looked at, the project around it and where to
// report. They run once every module is bound, so they read the binding table and change nothing.
import type { Span } from '../../lang/index';
import type { DiagnosticSink, SemanticDiagnosticCode } from '../diagnostics';
import type { BoundModule } from '../module';
import type { BindingTable } from '../program';
import type { ProjectScope } from '../scope';
import type { TypeResolver } from '../types-resolve';

/** The parts of a bound project the checks read. */
export interface ProjectTables {
	readonly project: ProjectScope;
	readonly types: TypeResolver;
	readonly table: BindingTable;
	readonly sink: DiagnosticSink;
}

/** One module being checked. */
export class DeclarationContext {
	constructor(
		readonly module: BoundModule,
		readonly tables: ProjectTables,
	) {}

	report(code: SemanticDiagnosticCode, span: Span, detail?: string): void {
		this.tables.sink.add(this.module.name, code, span, detail);
	}
}
