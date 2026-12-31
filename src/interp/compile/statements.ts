// Compiles a procedure body into its instruction list: one handler per statement kind, merged from
// the structured (control), jump and error (flow) and remaining (simple) tables.
import { FILES } from './files';
import type { Span, Statement } from '../../lang/index';
import { CodeBuilder, type Target } from './builder';
import type { Instr } from './types';
import { CONTROL } from './control';
import type { ExpressionCompiler } from './expressions';
import { FLOW } from './flow';
import { SIMPLE } from './simple';
import type {
	LoopStatement,
	StatementCompilerLike,
	StatementHandler,
	StatementHandlers,
} from './statement-types';

const HANDLERS: StatementHandlers = { ...SIMPLE, ...FILES, ...CONTROL, ...FLOW };

/** Loops: an error in their own end leaves the loop around them (`leaves`). */
const LOOPS: ReadonlySet<Statement['kind']> = new Set(['For', 'ForEach', 'DoLoop', 'While']);
/** Statements with an end of their own, where the program goes on. */
const ENDED: ReadonlySet<Statement['kind']> = new Set(['If', 'With', 'SelectCase', 'Label']);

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
		const { b } = this;
		const first = b.pc;
		(HANDLERS[s.kind] as StatementHandler<Statement['kind']>)(this, s as never);
		b.sequence = undefined;
		if (b.leave && !LOOPS.has(s.kind)) this.leaves(first);
	}

	/** An error in the instructions from `first` on goes to `b.leave` under Resume Next. */
	leaves(first: number): void {
		const { code, leave } = this.b;
		if (leave) for (let i = first; i < code.length; i++) (code[i] as Instr).skip ??= leave;
	}

	/**
	 * The statements of a loop. The end of a loop on one line is no place to resume at: when its last
	 * statement fails, the program goes on at `past`, or past the loop around it on that line.
	 */
	turn(s: LoopStatement, past: Target): void {
		const { b } = this;
		const outer = b.leave;
		s.body.forEach((x, i) => {
			const last = s.oneLine && i === s.body.length - 1 && !ENDED.has(x.kind);
			b.leave = last ? (outer ?? past) : undefined;
			this.statement(x);
		});
		b.leave = outer;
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
