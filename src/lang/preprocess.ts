import type { Expression } from './ast/expressions';
import type { ConditionalDirective, ConditionalValue } from './ast/module';
import { ConditionalEvalError, evaluateConditional, isTruthy } from './cc-eval';
import type { DiagnosticBag } from './diagnostics';
import type { VbaLangLimits } from './limits';
import { NestingLimit, ParserState } from './parser/cursor';
import { parseExpression } from './parser/expressions';
import type { SourcePosition, Span } from './span';
import type { DirectiveToken, Token } from './tokens';

export interface PreprocessResult {
	readonly tokens: Token[];
	readonly directives: ConditionalDirective[];
	readonly inactiveRanges: Span[];
}

interface Frame {
	readonly parentActive: boolean;
	active: boolean;
	taken: boolean;
	sawElse: boolean;
	readonly start: Span;
}

const DIRECTIVE_NAMES = {
	if: 'If',
	elseif: 'ElseIf',
	else: 'Else',
	end: 'EndIf',
	const: 'Const',
} as const;

/**
 * Applies `#If`/`#ElseIf`/`#Else`/`#End If` and `#Const` ([MS-VBAL] 3.4) to the token stream:
 * the tokens of inactive branches are dropped and their ranges recorded. `constants` is updated
 * by the `#Const` lines of active branches.
 */
export function preprocess(
	tokens: readonly Token[],
	constants: Map<string, ConditionalValue>,
	diagnostics: DiagnosticBag,
	limits: VbaLangLimits,
	bodyStart: SourcePosition,
): PreprocessResult {
	const output: Token[] = [];
	const directives: ConditionalDirective[] = [];
	const inactiveRanges: Span[] = [];
	const stack: Frame[] = [];
	const active = () => stack.length === 0 || (stack.at(-1)?.active ?? true);
	let lineStart = bodyStart;
	let inactiveUntil = -1;
	let i = 0;
	while (i < tokens.length) {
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
		if (first.kind === 'directive') {
			directives.push(handleDirective(first, line.slice(1, -1), last));
		} else if (active() || first.kind === 'eof') {
			for (const token of line) output.push(token);
		} else {
			const previous = inactiveRanges.at(-1);
			const lineEnd = last.kind === 'newline' ? last.span.start : last.span.end;
			if (previous && inactiveUntil === lineStart.offset)
				inactiveRanges[inactiveRanges.length - 1] = { start: previous.start, end: lineEnd };
			else inactiveRanges.push({ start: lineStart, end: lineEnd });
			inactiveUntil = last.span.end.offset;
		}
		lineStart = last.span.end;
		i = end + 1;
	}
	for (const frame of stack)
		diagnostics.add('conditional-compilation', '#If block without #End If', frame.start);
	return { tokens: output, directives, inactiveRanges };

	function handleDirective(
		token: DirectiveToken,
		rest: Token[],
		terminator: Token,
	): ConditionalDirective {
		const directive = DIRECTIVE_NAMES[token.directive];
		const eof: Token = { ...terminator, kind: 'eof' };
		const p = new ParserState([...rest, eof], diagnostics, limits);
		const span = (): Span => ({
			start: token.span.start,
			end: rest.at(-1)?.span.end ?? token.span.end,
		});
		let name: string | null = null;
		let expression: Expression | null = null;
		let value: ConditionalValue | null = null;
		const evaluate = (): ConditionalValue | null => {
			try {
				expression = parseExpression(p);
				if (token.directive !== 'const') p.expectWord('then', 'Then');
				return expression.kind === 'InvalidExpression'
					? null
					: evaluateConditional(expression, constants);
			} catch (error) {
				if (error instanceof ConditionalEvalError)
					diagnostics.add('conditional-compilation', error.message, span());
				else if (error instanceof NestingLimit)
					diagnostics.add('too-complex', 'Expression too complex', span());
				else throw error;
				return null;
			}
		};
		const top = stack.at(-1);
		switch (token.directive) {
			case 'const': {
				const nameToken = p.token;
				if (nameToken.kind === 'word') {
					p.advance();
					name = nameToken.name;
				} else p.expected('identifier');
				p.expectPunct('=');
				if (active()) {
					value = evaluate();
					if (name !== null && value !== null) constants.set(name.toLowerCase(), value);
				}
				break;
			}
			case 'if': {
				const parentActive = active();
				value = parentActive ? evaluate() : null;
				const taken = value !== null && isTruthy(value);
				stack.push({ parentActive, active: taken, taken, sawElse: false, start: token.span });
				break;
			}
			case 'elseif':
				if (!top || top.sawElse) {
					diagnostics.add('conditional-compilation', '#ElseIf without #If', token.span);
					break;
				}
				value = top.parentActive && !top.taken ? evaluate() : null;
				top.active = value !== null && isTruthy(value);
				top.taken ||= top.active;
				break;
			case 'else':
				if (!top || top.sawElse) {
					diagnostics.add('conditional-compilation', '#Else without #If', token.span);
					break;
				}
				top.sawElse = true;
				top.active = top.parentActive && !top.taken;
				top.taken = true;
				break;
			case 'end':
				p.expectWord('if', 'If');
				if (!stack.pop())
					diagnostics.add('conditional-compilation', '#End If without #If', token.span);
				break;
		}
		if (p.token.kind !== 'eof' && (active() || token.directive !== 'const')) {
			if (value !== null || token.directive === 'else' || token.directive === 'end')
				p.expected('end of statement');
		}
		return { kind: 'ConditionalDirective', span: span(), directive, name, expression, value };
	}
}
