import type { Expression } from '../ast/expressions';
import type { ConditionalDirective, ConditionalValue } from '../ast/module';
import type { DiagnosticBag } from '../diagnostics';
import type { VbaLangLimits } from '../limits';
import { NestingLimit } from '../parser/cursor';
import { Parser } from '../parser/parser';
import type { SourcePosition, Span } from '../span';
import type { DirectiveToken, Token } from '../tokens';
import { ConditionalEvalError, ConditionalEvaluator, isTruthy } from './cc-eval';

export interface PreprocessResult {
	readonly tokens: Token[];
	readonly directives: ConditionalDirective[];
	readonly inactiveRanges: Span[];
}

/** One open `#If`. */
interface Frame {
	readonly parentActive: boolean;
	/** Whether the current branch is compiled. */
	active: boolean;
	/** Whether a branch has been taken already. */
	taken: boolean;
	sawElse: boolean;
	readonly start: Span;
}

const DIRECTIVE_NAMES = {
	if: 'If',
	elseif: 'ElseIf',
	else: 'Else',
	end: 'EndIf',
	endif: 'EndIf',
	const: 'Const',
} as const;

/** The tokens of one directive line, read with a parser of their own. */
interface DirectiveLine {
	readonly token: DirectiveToken;
	readonly parser: Parser;
	/** Whether anything follows the directive keyword. */
	readonly hasRest: boolean;
	readonly span: Span;
}

/**
 * Applies `#If`/`#ElseIf`/`#Else`/`#End If` and `#Const` ([MS-VBAL] 3.4) to a token stream: the
 * tokens of inactive branches are dropped and their ranges recorded. `#Const` lines of active
 * branches update `constants`. One instance processes one token stream.
 */
export class Preprocessor {
	readonly #output: Token[] = [];
	readonly #directives: ConditionalDirective[] = [];
	readonly #inactiveRanges: Span[] = [];
	readonly #stack: Frame[] = [];
	readonly #evaluator: ConditionalEvaluator;
	#inactiveUntil = -1;

	constructor(
		private readonly constants: Map<string, ConditionalValue>,
		private readonly diagnostics: DiagnosticBag,
		private readonly limits: VbaLangLimits,
	) {
		this.#evaluator = new ConditionalEvaluator(constants);
	}

	run(tokens: readonly Token[], bodyStart: SourcePosition): PreprocessResult {
		let lineStart = bodyStart;
		for (let i = 0; i < tokens.length;) {
			let end = i;
			while (
				end < tokens.length - 1 &&
				tokens[end]?.kind !== 'newline' &&
				tokens[end]?.kind !== 'eof'
			)
				end++;
			const line = tokens.slice(i, end + 1);
			const first = line[0] as Token;
			const last = line.at(-1) as Token;
			if (first.kind === 'directive')
				this.#directives.push(this.#directive(first, line.slice(1, -1), last));
			else if (this.#active() || first.kind === 'eof')
				for (const token of line) this.#output.push(token);
			else this.#markInactive(lineStart, last);
			lineStart = last.span.end;
			i = end + 1;
		}
		for (const frame of this.#stack)
			this.diagnostics.add('conditional-compilation', '#If block without #End If', frame.start);
		return {
			tokens: this.#output,
			directives: this.#directives,
			inactiveRanges: this.#inactiveRanges,
		};
	}

	#active(): boolean {
		return this.#stack.at(-1)?.active ?? true;
	}

	/** Records a dropped line, merging it with the range of the line before when they touch. */
	#markInactive(lineStart: SourcePosition, last: Token): void {
		const ranges = this.#inactiveRanges;
		const previous = ranges.at(-1);
		const lineEnd = last.kind === 'newline' ? last.span.start : last.span.end;
		if (previous && this.#inactiveUntil === lineStart.offset)
			ranges[ranges.length - 1] = { start: previous.start, end: lineEnd };
		else ranges.push({ start: lineStart, end: lineEnd });
		this.#inactiveUntil = last.span.end.offset;
	}

	#directive(token: DirectiveToken, rest: Token[], terminator: Token): ConditionalDirective {
		const eof: Token = { ...terminator, kind: 'eof' };
		const parser = new Parser([...rest, eof], this.diagnostics, this.limits);
		const span = { start: token.span.start, end: rest.at(-1)?.span.end ?? token.span.end };
		const line: DirectiveLine = { token, parser, hasRest: rest.length > 0, span };
		let name: string | null = null;
		let evaluated: { expression: Expression | null; value: ConditionalValue | null } = {
			expression: null,
			value: null,
		};
		switch (token.directive) {
			case 'const':
				({ name, evaluated } = this.#const(line));
				break;
			case 'if':
				evaluated = this.#if(line);
				break;
			case 'elseif':
				evaluated = this.#elseIf(line);
				break;
			case 'else':
				this.#else(line);
				break;
			case 'end':
			case 'endif':
				this.#end(line);
				break;
		}
		const p = parser.cursor;
		const checked =
			evaluated.value !== null || token.directive === 'end' || token.directive === 'endif';
		if (p.token.kind !== 'eof' && checked) p.expected('end of statement');
		const directive = DIRECTIVE_NAMES[token.directive];
		return { kind: 'ConditionalDirective', span, directive, name, ...evaluated };
	}

	/** Parses and evaluates the line's expression (and `Then`, except after `#Const`). */
	#evaluate(line: DirectiveLine): {
		expression: Expression | null;
		value: ConditionalValue | null;
	} {
		const p = line.parser.cursor;
		let expression: Expression | null = null;
		try {
			expression = line.parser.expressions.parse();
			if (line.token.directive !== 'const') p.expectWord('then', 'Then');
			if (expression.kind === 'InvalidExpression') return { expression, value: null };
			return {
				expression,
				value: this.#evaluator.evaluate(expression, line.token.directive === 'const'),
			};
		} catch (error) {
			if (error instanceof ConditionalEvalError)
				this.diagnostics.add('conditional-compilation', error.message, line.span);
			else if (error instanceof NestingLimit)
				this.diagnostics.add('too-complex', 'Expression too complex', line.span);
			else throw error;
			return { expression, value: null };
		}
	}

	/** Whether a condition's value is true; a text that spells no number is a Type mismatch. */
	#holds(line: DirectiveLine, value: ConditionalValue | null): boolean {
		if (value === null) return false;
		try {
			return isTruthy(value);
		} catch (error) {
			if (!(error instanceof ConditionalEvalError)) throw error;
			this.diagnostics.add('conditional-compilation', error.message, line.span);
			return false;
		}
	}

	#const(line: DirectiveLine) {
		const p = line.parser.cursor;
		const nameToken = p.token;
		let name: string | null = null;
		if (nameToken.kind === 'word') {
			p.advance();
			name = nameToken.name;
		} else p.expected('identifier');
		p.expectPunct('=');
		if (!this.#active()) {
			p.skipToStatementEnd();
			return { name, evaluated: { expression: null, value: null } };
		}
		const evaluated = this.#evaluate(line);
		if (name !== null && evaluated.value !== null)
			this.constants.set(name.toLowerCase(), evaluated.value);
		return { name, evaluated };
	}

	#if(line: DirectiveLine) {
		const parentActive = this.#active();
		const evaluated = parentActive ? this.#evaluate(line) : { expression: null, value: null };
		const taken = this.#holds(line, evaluated.value);
		this.#stack.push({
			parentActive,
			active: taken,
			taken,
			sawElse: false,
			start: line.token.span,
		});
		return evaluated;
	}

	#elseIf(line: DirectiveLine) {
		const top = this.#stack.at(-1);
		if (!top || top.sawElse) {
			this.diagnostics.add('conditional-compilation', '#ElseIf without #If', line.token.span);
			return { expression: null, value: null };
		}
		const evaluated =
			top.parentActive && !top.taken ? this.#evaluate(line) : { expression: null, value: null };
		top.active = this.#holds(line, evaluated.value);
		top.taken ||= top.active;
		return evaluated;
	}

	/**
	 * `#Else`. Followed by anything (`#Else If x Then`, `#Else Foo`), the VBA editor reads a branch
	 * that is never compiled and that does not count as the `#Else` (a later `#ElseIf` or `#Else`
	 * still works), and reports a Syntax error when an earlier branch was taken.
	 */
	#else(line: DirectiveLine): void {
		const top = this.#stack.at(-1);
		if (!top || top.sawElse) {
			this.diagnostics.add('conditional-compilation', '#Else without #If', line.token.span);
			return;
		}
		line.parser.cursor.skipToStatementEnd();
		if (line.hasRest) {
			if (top.parentActive && top.taken)
				this.diagnostics.add('conditional-compilation', 'Syntax error', line.span);
			top.active = false;
			return;
		}
		top.sawElse = true;
		top.active = top.parentActive && !top.taken;
		top.taken = true;
	}

	#end(line: DirectiveLine): void {
		if (line.token.directive === 'end') line.parser.cursor.expectWord('if', 'If');
		if (!this.#stack.pop())
			this.diagnostics.add('conditional-compilation', '#End If without #If', line.token.span);
	}
}
