import type { Expression } from '../ast/expressions';
import type {
	DoLoopStatement,
	ForEachStatement,
	ForStatement,
	LoopCondition,
	Statement,
	WhileStatement,
	WithStatement,
} from '../ast/statements';
import type { Span } from '../span';
import type { Token, WordToken } from '../tokens';
import { ParserPart } from './part';
import { terminatorAt } from './terminators';

interface NextClause {
	readonly counter: Expression | null;
	readonly shared: boolean;
	/** The loop's span: from `For` to its `Next [counter]`, without the comma of `Next j, i`. */
	readonly span: Span;
}

/** A comparable key for a loop variable (`i`, `Me.i`, `obj.Count`), or null when it has none. */
function variableKey(expression: Expression): string | null {
	switch (expression.kind) {
		case 'Name':
			return expression.name.name.toLowerCase();
		case 'Me':
			return 'me';
		case 'MemberAccess': {
			const object = expression.object ? variableKey(expression.object) : '';
			return object === null ? null : `${object}.${expression.member.name.toLowerCase()}`;
		}
		default:
			return null;
	}
}

/** `For`, `For Each`, `Do`, `While` and `With` blocks ([MS-VBAL] 5.4.2.3 to 5.4.2.7, 5.4.2.21). */
export class LoopParser extends ParserPart {
	/** The statements of a loop, and what tells whether it is on one line once its end is read. */
	#body(kind: 'for' | 'do' | 'while', line: number): { body: Statement[]; oneLine: () => object } {
		const { p } = this;
		const body = this.parser.blocks.parse(kind);
		const { colons } = p;
		return {
			body,
			oneLine: () => (body.length > 0 && colons < 2 && p.lines === line ? { oneLine: true } : {}),
		};
	}

	parseFor(): ForStatement | ForEachStatement {
		const p = this.p;
		const expressions = this.parser.expressions;
		const line = p.lines;
		const start = p.advance();
		if (p.eatWord('each')) {
			const element = expressions.postfix();
			p.expectWord('in', 'In');
			const collection = expressions.parse();
			const { body, oneLine } = this.#body('for', line);
			const next = this.#next(start, element);
			return {
				kind: 'ForEach',
				...oneLine(),
				span: next.span,
				element,
				collection,
				body,
				nextCounter: next.counter,
				sharedNext: next.shared,
			};
		}
		const counter = expressions.postfix();
		p.expectPunct('=');
		const from = expressions.parse();
		p.expectWord('to', 'To');
		const to = expressions.parse();
		const step = p.eatWord('step') ? expressions.parse() : null;
		const { body, oneLine } = this.#body('for', line);
		const next = this.#next(start, counter);
		return {
			kind: 'For',
			...oneLine(),
			span: next.span,
			counter,
			start: from,
			end: to,
			step,
			body,
			nextCounter: next.counter,
			sharedNext: next.shared,
		};
	}

	/**
	 * Consumes the `Next [counter]` that closes a `For`. In `Next j, i` the comma closes the
	 * outer loop: the cursor reads a `Next` in its place (the token list is not changed). A
	 * counter that is not the loop's is VBA's "Invalid Next control variable reference".
	 */
	#next(start: Token, loopCounter: Expression): NextClause {
		const p = this.p;
		if (terminatorAt(p) !== 'next') {
			p.error('block-mismatch', 'For without Next', start.span);
			return { counter: null, shared: false, span: p.spanFrom(start) };
		}
		const shared = (p.advance() as WordToken).synthetic === true;
		if (p.atStatementEnd()) return { counter: null, shared, span: p.spanFrom(start) };
		const counter = this.parser.expressions.postfix();
		const expected = variableKey(loopCounter);
		const actual = variableKey(counter);
		if (expected !== null && actual !== null && expected !== actual)
			p.error('block-mismatch', 'Invalid Next control variable reference', counter.span);
		const span = p.spanFrom(start);
		const comma = p.token;
		if (comma.kind === 'punct' && comma.value === ',') {
			p.advance();
			const { text, span, spaceBefore, afterContinuation } = comma;
			p.readNext({
				kind: 'word',
				text,
				span,
				spaceBefore,
				afterContinuation,
				lineStart: false,
				name: 'Next',
				lower: 'next',
				suffix: null,
				bracketed: false,
				keyword: 'next',
				synthetic: true,
			});
		}
		return { counter, shared, span };
	}

	#condition(position: 'pre' | 'post'): LoopCondition | null {
		const p = this.p;
		const token = p.token;
		const mode = p.isWord('while') ? 'While' : p.isWord('until') ? 'Until' : null;
		if (!mode) return null;
		p.advance();
		const expression = this.parser.expressions.parse();
		return { kind: 'LoopCondition', span: p.spanFrom(token), mode, position, expression };
	}

	parseDo(): DoLoopStatement {
		const p = this.p;
		const line = p.lines;
		const start = p.advance();
		let condition = this.#condition('pre');
		const { body, oneLine } = this.#body('do', line);
		if (terminatorAt(p) === 'loop') {
			const loop = p.advance();
			const post = this.#condition('post');
			if (post && condition)
				p.error('unexpected', 'Do and Loop cannot both have a condition', loop.span);
			condition ??= post;
		} else p.error('block-mismatch', 'Do without Loop', start.span);
		return { kind: 'DoLoop', ...oneLine(), span: p.spanFrom(start), condition, body };
	}

	parseWhile(): WhileStatement {
		const p = this.p;
		const line = p.lines;
		const start = p.advance();
		const condition = this.parser.expressions.parse();
		const { body, oneLine } = this.#body('while', line);
		if (terminatorAt(p) === 'wend') p.advance();
		else p.error('block-mismatch', 'While without Wend', start.span);
		return { kind: 'While', ...oneLine(), span: p.spanFrom(start), condition, body };
	}

	parseWith(): WithStatement {
		const p = this.p;
		const start = p.advance();
		const object = this.parser.expressions.parse();
		const body = this.parser.blocks.parse('with');
		if (!this.parser.blocks.eatEnd('endwith'))
			p.error('block-mismatch', 'With without End With', start.span);
		return { kind: 'With', span: p.spanFrom(start), object, body };
	}
}
