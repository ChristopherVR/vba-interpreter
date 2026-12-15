// Compiles a procedure body into its instruction list: one handler per statement kind, merged from
// the structured (control), jump and error (flow) and remaining (simple) tables.
import { FILES } from './files';
import type { Span, Statement } from '../../lang/index';
import { CodeBuilder } from './builder';
import { CONTROL } from './control';
import type { ExpressionCompiler } from './expressions';
import { FLOW } from './flow';
import { SIMPLE } from './simple';
import type { StatementCompilerLike, StatementHandler, StatementHandlers } from './statement-types';

const HANDLERS: StatementHandlers = { ...SIMPLE, ...FILES, ...CONTROL, ...FLOW };

export class StatementCompiler implements StatementCompilerLike {
	readonly b = new CodeBuilder();

	constructor(readonly x: ExpressionCompiler) {}

	block(body: readonly Statement[]): void {
		for (const s of body) this.statement(s);
	}

	statement(s: Statement): void {
		this.at(s);
		if (s.kind === 'Label') this.b.sequence = undefined;
		if (s.kind === 'Stop' && this.b.sequence) this.b.sequence = 'stop';
		(HANDLERS[s.kind] as StatementHandler<Statement['kind']>)(this, s as never);
		this.b.sequence = undefined;
	}

	at(node: { readonly span: Span }): void {
		if (this.x.ctx.services.host.debugger) this.b.sequence = 'statement';
		this.b.line = node.span.start.line;
		this.b.column = node.span.start.column;
	}

	/** Compiles a body and closes it: the procedure end is the instruction after the last. */
	body(body: readonly Statement[]): CodeBuilder {
		this.block(body);
		this.b.mark(this.b.end);
		for (const [name, t] of this.b.labels)
			if (t.pc < 0) throw new Error(`label ${name} was never placed`);
		return this.b;
	}
}
