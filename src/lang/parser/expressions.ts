import type { Argument, Expression, NameRef } from '../ast/expressions';
import { EXPRESSION_NAMES } from '../keywords';
import { emptySpanAt } from '../span';
import type { ParserState } from './cursor';
import { nameRefOf, parseTypeRef } from './names';
import { NEGATION_OPERAND, NOT_OPERAND, PRECEDENCE, binaryOperatorAt } from './operators';

export { nameRefOf, parseTypeRef } from './names';

/** Parses a full expression. */
export function parseExpression(p: ParserState): Expression {
	p.enter();
	try {
		return parseBinary(p, 0);
	} finally {
		p.leave();
	}
}

// Each link of a left-associative chain (`a & b & c`) deepens the tree by one, so it counts
// towards the nesting limit like a parenthesis: executors walking the tree stay within the stack.
function parseBinary(p: ParserState, minPrecedence: number): Expression {
	let left = parseUnary(p);
	let links = 0;
	try {
		for (;;) {
			const operator = binaryOperatorAt(p.token);
			if (!operator) return left;
			const precedence = PRECEDENCE[operator];
			if (precedence < minPrecedence) return left;
			p.enter();
			links++;
			p.advance();
			const right = parseBinary(p, precedence + 1);
			left = {
				kind: 'Binary',
				span: { start: left.span.start, end: right.span.end },
				operator,
				left,
				right,
			};
		}
	} finally {
		p.depth -= links;
	}
}

function parseUnary(p: ParserState): Expression {
	const start = p.token;
	const negation = p.isPunct('-') || p.isPunct('+');
	if (negation || p.isWord('not')) {
		p.enter();
		try {
			p.advance();
			const operand = parseBinary(p, negation ? NEGATION_OPERAND : NOT_OPERAND);
			const operator = negation
				? start.kind === 'punct' && start.value === '+'
					? '+'
					: '-'
				: 'Not';
			return { kind: 'Unary', span: p.spanFrom(start), operator, operand };
		} finally {
			p.leave();
		}
	}
	if (p.eatWord('typeof')) {
		const expression = parsePostfix(p);
		p.expectWord('is', 'Is');
		const type = parseTypeRef(p);
		return { kind: 'TypeOf', span: p.spanFrom(start), expression, type };
	}
	if (p.eatWord('new')) return { kind: 'New', span: p.spanFrom(start), type: parseTypeRef(p) };
	if (p.eatWord('addressof'))
		return { kind: 'AddressOf', span: p.spanFrom(start), procedure: parsePostfix(p) };
	return parsePostfix(p);
}

/** Parses a literal, name, parenthesised or `With`-relative expression. */
function parsePrimary(p: ParserState): Expression {
	const token = p.token;
	switch (token.kind) {
		case 'number':
			p.advance();
			return {
				kind: 'NumberLiteral',
				span: token.span,
				value: token.value,
				bigValue: token.bigValue,
				literalType: token.literalType,
				radix: token.radix,
				suffix: token.suffix,
				text: token.text,
			};
		case 'string':
			p.advance();
			return { kind: 'StringLiteral', span: token.span, value: token.value };
		case 'date':
			p.advance();
			return { kind: 'DateLiteral', span: token.span, value: token.value, parts: token.parts };
		case 'word': {
			const keyword = token.keyword;
			if (keyword === 'true' || keyword === 'false') {
				p.advance();
				return { kind: 'BooleanLiteral', span: token.span, value: keyword === 'true' };
			}
			if (keyword === 'nothing' || keyword === 'empty' || keyword === 'null') {
				p.advance();
				const kind =
					keyword === 'nothing'
						? 'NothingLiteral'
						: keyword === 'empty'
							? 'EmptyLiteral'
							: 'NullLiteral';
				return { kind, span: token.span };
			}
			if (keyword === 'me') {
				p.advance();
				return { kind: 'Me', span: token.span };
			}
			if (keyword === null || EXPRESSION_NAMES.has(keyword)) {
				p.advance();
				return { kind: 'Name', span: token.span, name: nameRefOf(token) };
			}
			break;
		}
		case 'punct':
			if (token.value === '(') {
				p.advance();
				const expression = parseExpression(p);
				p.expectPunct(')');
				return { kind: 'Paren', span: p.spanFrom(token), expression };
			}
			if (token.value === '.' || token.value === '!') {
				p.advance();
				const member = parseMemberName(p);
				return token.value === '.'
					? { kind: 'MemberAccess', span: p.spanFrom(token), object: null, member }
					: { kind: 'DictionaryAccess', span: p.spanFrom(token), object: null, key: member };
			}
			if (token.value === '#') {
				p.advance();
				p.enter();
				try {
					const expression = parsePostfix(p);
					return { kind: 'FileNumber', span: p.spanFrom(token), expression };
				} finally {
					p.leave();
				}
			}
			break;
	}
	p.expected('expression');
	return { kind: 'InvalidExpression', span: emptySpanAt(token.span.start) };
}

/** The name after `.` or `!`: any word, keywords included (`Range.End`, `rs!Name`). */
export function parseMemberName(p: ParserState): NameRef {
	const token = p.token;
	if (token.kind === 'word') {
		p.advance();
		return nameRefOf(token);
	}
	p.expected('identifier');
	return {
		kind: 'NameRef',
		span: emptySpanAt(token.span.start),
		name: '',
		suffix: null,
		bracketed: false,
	};
}

export interface PostfixOptions {
	/** Stop before a `(` that follows whitespace: at the start of a call statement it opens the arguments. */
	readonly stopAtSpacedParen?: boolean;
}

/** Parses a primary expression and its `.member`, `!key` and `(arguments)` suffixes. */
export function parsePostfix(p: ParserState, options: PostfixOptions = {}): Expression {
	return continuePostfix(p, parsePrimary(p), options);
}

/** Continues a postfix chain after `expression`. */
export function continuePostfix(
	p: ParserState,
	expression: Expression,
	options: PostfixOptions = {},
): Expression {
	let result = expression;
	let links = 0;
	try {
		for (;;) {
			const token = p.token;
			if (token.kind !== 'punct') return result;
			const spaced = token.spaceBefore && !token.afterContinuation;
			const member = (token.value === '.' || token.value === '!') && !spaced;
			if (!member && !(token.value === '(' && !(options.stopAtSpacedParen && token.spaceBefore)))
				return result;
			p.enter();
			links++;
			result = postfixLink(p, result, token.value === '(' ? '(' : token.value === '.' ? '.' : '!');
		}
	} finally {
		p.depth -= links;
	}
}

/** Parses one `.member`, `!key` or `(arguments)` after `result`. */
function postfixLink(p: ParserState, result: Expression, link: '.' | '!' | '('): Expression {
	p.advance();
	if (link === '(') {
		const args = parseArgumentList(p, true);
		return {
			kind: 'CallOrIndex',
			span: { start: result.span.start, end: p.previousEnd },
			target: result,
			args,
		};
	}
	const member = parseMemberName(p);
	const span = { start: result.span.start, end: p.previousEnd };
	return link === '.'
		? { kind: 'MemberAccess', span, object: result, member }
		: { kind: 'DictionaryAccess', span, object: result, key: member };
}

/**
 * Parses arguments: inside parentheses up to `)` when `parenthesised`, else up to the end of the
 * statement. Omitted arguments are kept with a null value.
 */
export function parseArgumentList(p: ParserState, parenthesised: boolean): Argument[] {
	const args: Argument[] = [];
	if (parenthesised && p.eatPunct(')')) return args;
	const atListEnd = () => (parenthesised ? p.isPunct(')') || p.atLineEnd() : p.atStatementEnd());
	for (;;) {
		const start = p.token;
		let argument: Argument;
		if (p.isPunct(',') || atListEnd()) {
			argument = {
				kind: 'Argument',
				span: emptySpanAt(start.span.start),
				value: null,
				name: null,
				byVal: false,
			};
		} else {
			let name: NameRef | null = null;
			if (start.kind === 'word' && p.isPunct(':=', 1)) {
				name = nameRefOf(start);
				p.advance();
				p.advance();
			}
			const byVal = p.eatWord('byval') !== null;
			const value = parseExpression(p);
			argument = { kind: 'Argument', span: p.spanFrom(start), value, name, byVal };
		}
		args.push(argument);
		if (!p.eatPunct(',')) break;
	}
	if (parenthesised) p.expectPunct(')');
	return args;
}
