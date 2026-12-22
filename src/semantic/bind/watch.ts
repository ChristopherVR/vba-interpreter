// Binds one expression or assignment a debugger's user typed, in the scope of a procedure that is
// already bound. Undeclared names are errors (nothing is declared by looking at it), and nothing
// is recorded in the project: diagnostics are the watch's own and its AST nodes are forgotten on
// `release`.
import {
	forEachChild,
	parseModule,
	type AssignmentStatement,
	type Expression,
} from '../../lang/index';
import { DiagnosticSink } from '../diagnostics';
import type { BoundProcedure } from '../procedure';
import type { BoundProgram } from '../program';
import { BindContext } from './context';
import { ExpressionBinder } from './expressions';
import { StatementBinder } from './statements';

/** Longest text a watch takes, in UTF-16 units. */
export const MAX_WATCH_LENGTH = 1024;

/** A bound watch: `statement.value` is the expression of a value watch. */
export interface BoundWatch {
	readonly statement: AssignmentStatement;
	/** Drops the watch's nodes from the program's side tables, once compiled. */
	release(): void;
}

/** A watch that does not compile: the editor's message. */
export interface WatchError {
	readonly error: string;
}

/**
 * Binds `text` in the scope of `procedure`: an expression (`value`), or an assignment written as a
 * statement (`assign`: `x = 5`, `Set o = Nothing`). `line` is where the procedure stands: the
 * `With` blocks around it give `.Member` its object.
 */
export function bindWatch(
	program: BoundProgram,
	procedure: BoundProcedure,
	text: string,
	kind: 'value' | 'assign',
	line = 0,
): BoundWatch | WatchError {
	const from = program.contextOf(procedure);
	if (!from) return { error: 'Syntax error' };
	if (text.length > MAX_WATCH_LENGTH) return { error: 'Line is too long' };
	if (/[\r\n\u2028\u2029]/.test(text)) return { error: 'Syntax error' };
	const { module: ast, diagnostics } = parseModule(
		`Sub Watch()\r\n${kind === 'value' ? 'Watch = ' : ''}${text}\r\nEnd Sub\r\n`,
		{ moduleKind: from.module.kind, basic: from.module.basic === true },
	);
	const broken = diagnostics.find((d) => d.severity === 'error');
	if (broken) return { error: broken.message };
	const sub = ast.members.length === 1 ? ast.members[0] : undefined;
	const body = sub?.kind === 'ProcedureDeclaration' ? sub.body : [];
	const statement = body[0];
	if (body.length !== 1 || statement?.kind !== 'Assignment') return { error: 'Syntax error' };
	const sink = new DiagnosticSink(8);
	const { module, scope, procedureScope, table, ids, types } = from;
	const ctx = new BindContext(
		module,
		procedure,
		scope,
		procedureScope,
		table,
		sink,
		ids,
		types,
		true,
	);
	for (const block of procedure.withBlocks) {
		const { start, end } = block.statement.span;
		if (start.line < line && line <= end.line) ctx.withStack.push(block);
	}
	const binder = new ExpressionBinder(ctx);
	if (kind === 'value') binder.objectValue(statement.value);
	else new StatementBinder(binder).statement(statement);
	const release = (): void => {
		const drop = (node: Expression): void => {
			table.bindings.delete(node);
			table.invocations.delete(node);
			table.withRefs.delete(node);
			table.types.delete(node);
			table.objectUses.delete(node);
			forEachChild(node, (child) => drop(child as Expression));
		};
		drop(statement.target);
		drop(statement.value);
	};
	const failed = sink.items.find((d) => d.severity === 'error');
	if (!failed) return { statement, release };
	release();
	return { error: failed.message };
}
