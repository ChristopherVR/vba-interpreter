import type { Expression, NameRef, TypeRef } from '../ast/expressions';
import { BUILTIN_TYPES, EXPRESSION_NAMES } from '../keywords';
import { emptySpanAt } from '../span';
import { nameRefOf } from './names';
import {
	NEGATION_OPERAND,
	NOT_OPERAND,
	PRECEDENCE,
	binaryOperatorAt,
	spacedComparisonAt,
} from './operators';
import { ParserPart } from './part';

export interface PostfixOptions {
	/** Stop before a `(` that follows whitespace: at the start of a call statement it opens the arguments. */
	readonly stopAtSpacedParen?: boolean;
}

/** The functions whose arguments may be written `#n` ([MS-VBAL] 6.1.2.6.1.11: `Input(5, #1)`). */
const FILE_NUMBER_FUNCTIONS: ReadonlySet<string> = new Set(['input', 'inputb']);

/** Expressions ([MS-VBAL] 5.6): operators by precedence, literals, names and postfix chains. */
export class ExpressionParser extends ParserPart {
	/** Parses a full expression. */
	parse(): Expression {
		return this.p.nested(() => this.#binary(0));
	}

	// Each link of a left-associative chain (`a & b & c`) deepens the tree by one, so it counts
	// towards the nesting limit like a parenthesis: executors walking the tree stay within the stack.
	#binary(minPrecedence: number): Expression {
		const p = this.p;
		let left = this.#unary();
		let links = 0;
		try {
			for (;;) {
				const spaced = spacedComparisonAt(p);
				const operator = spaced ?? binaryOperatorAt(p.token);
				if (!operator) return left;
				const precedence = PRECEDENCE[operator];
				if (precedence < minPrecedence) return left;
				p.enter();
				links++;
				p.advance();
				if (spaced) p.advance();
				const right = this.#binary(precedence + 1);
				const span = { start: left.span.start, end: right.span.end };
				left = { kind: 'Binary', span, operator, left, right };
			}
		} finally {
			p.depth -= links;
		}
	}

	#unary(): Expression {
		const p = this.p;
		const start = p.token;
		const negation = p.isPunct('-') || p.isPunct('+');
		if (negation || p.isWord('not')) {
			const operator = !negation ? 'Not' : start.text === '+' ? '+' : '-';
			return p.nested(() => {
				p.advance();
				const operand = this.#binary(negation ? NEGATION_OPERAND : NOT_OPERAND);
				return { kind: 'Unary', span: p.spanFrom(start), operator, operand };
			});
		}
		if (p.eatWord('typeof')) {
			const expression = this.postfix();
			p.expectWord('is', 'Is');
			const type = this.typeRef();
			return { kind: 'TypeOf', span: p.spanFrom(start), expression, type };
		}
		if (p.eatWord('new')) {
			const type = this.typeRef();
			return { kind: 'New', span: p.spanFrom(start), type };
		}
		if (p.eatWord('addressof')) {
			const procedure = this.postfix();
			return { kind: 'AddressOf', span: p.spanFrom(start), procedure };
		}
		return this.postfix();
	}

	/** Parses a literal, name, parenthesised or `With`-relative expression. */
	#primary(): Expression {
		const p = this.p;
		const token = p.token;
		switch (token.kind) {
			case 'number': {
				p.advance();
				const { value, bigValue, exact, literalType, radix, suffix, text } = token;
				const span = token.span;
				return {
					kind: 'NumberLiteral',
					span,
					value,
					bigValue,
					exact,
					literalType,
					radix,
					suffix,
					text,
				};
			}
			case 'string':
				p.advance();
				return { kind: 'StringLiteral', span: token.span, value: token.value };
			case 'date':
				p.advance();
				return { kind: 'DateLiteral', span: token.span, value: token.value, parts: token.parts };
			case 'invalid':
				// The lexer has reported it (an invalid character or date literal).
				p.advance();
				return { kind: 'InvalidExpression', span: token.span };
			case 'word':
				return this.#word() ?? this.#missing();
			case 'punct':
				if (token.value === '(') {
					p.advance();
					const expression = this.parse();
					p.expectPunct(')');
					return { kind: 'Paren', span: p.spanFrom(token), expression };
				}
				if (token.value === '.' || token.value === '!') {
					p.advance();
					const member = this.memberName();
					return token.value === '.'
						? { kind: 'MemberAccess', span: p.spanFrom(token), object: null, member }
						: { kind: 'DictionaryAccess', span: p.spanFrom(token), object: null, key: member };
				}
				break;
		}
		return this.#missing();
	}

	/** A literal keyword, `Me` or a name; null for a reserved word that cannot start an expression. */
	#word(): Expression | null {
		const p = this.p;
		const token = p.token;
		if (token.kind !== 'word') return null;
		const { keyword, span } = token;
		if (keyword === 'true' || keyword === 'false') {
			p.advance();
			return { kind: 'BooleanLiteral', span, value: keyword === 'true' };
		}
		if (keyword === 'nothing' || keyword === 'empty' || keyword === 'null') {
			p.advance();
			const kind =
				keyword === 'nothing'
					? 'NothingLiteral'
					: keyword === 'empty'
						? 'EmptyLiteral'
						: 'NullLiteral';
			return { kind, span };
		}
		if (keyword === 'me') {
			p.advance();
			return { kind: 'Me', span };
		}
		if (keyword !== null && !EXPRESSION_NAMES.has(keyword)) return null;
		p.advance();
		return { kind: 'Name', span, name: nameRefOf(token) };
	}

	#missing(): Expression {
		this.p.expected('expression');
		return { kind: 'InvalidExpression', span: emptySpanAt(this.p.token.span.start) };
	}

	/** The name after `.` or `!`: any word, keywords included (`Range.End`, `rs!Name`). */
	memberName(): NameRef {
		const p = this.p;
		const token = p.token;
		if (token.kind === 'word') {
			p.advance();
			return nameRefOf(token);
		}
		p.expected('identifier');
		const span = emptySpanAt(token.span.start);
		return { kind: 'NameRef', span, name: '', suffix: null, bracketed: false };
	}

	/** Parses a primary expression and its `.member`, `!key` and `(arguments)` suffixes. */
	postfix(options: PostfixOptions = {}): Expression {
		return this.continuePostfix(this.#primary(), options);
	}

	/** Continues a postfix chain after `expression`. */
	continuePostfix(expression: Expression, options: PostfixOptions = {}): Expression {
		const p = this.p;
		let result = expression;
		let links = 0;
		try {
			for (;;) {
				const token = p.token;
				if (token.kind !== 'punct') return result;
				const spaced = token.spaceBefore && !token.afterContinuation;
				const member = (token.value === '.' || token.value === '!') && !spaced;
				const call = token.value === '(' && !(options.stopAtSpacedParen && token.spaceBefore);
				if (!member && !call) return result;
				p.enter();
				links++;
				result = this.#link(result, token.value === '(' ? '(' : token.value === '.' ? '.' : '!');
			}
		} finally {
			p.depth -= links;
		}
	}

	/** Parses one `.member`, `!key` or `(arguments)` after `result`. */
	#link(result: Expression, link: '.' | '!' | '('): Expression {
		const p = this.p;
		p.advance();
		if (link === '(') {
			const fileNumbers =
				result.kind === 'Name' && FILE_NUMBER_FUNCTIONS.has(result.name.name.toLowerCase());
			const args = this.parser.arguments.list(true, fileNumbers);
			const span = { start: result.span.start, end: p.previousEnd };
			return { kind: 'CallOrIndex', span, target: result, args };
		}
		const member = this.memberName();
		const span = { start: result.span.start, end: p.previousEnd };
		return link === '.'
			? { kind: 'MemberAccess', span, object: result, member }
			: { kind: 'DictionaryAccess', span, object: result, key: member };
	}

	/** Parses a possibly qualified type name: `Long`, `Collection`, `Excel.Worksheet`. */
	typeRef(): TypeRef {
		const p = this.p;
		const start = p.token;
		const parts: NameRef[] = [];
		for (;;) {
			const token = p.token;
			if (token.kind !== 'word') {
				p.expected('identifier');
				break;
			}
			p.advance();
			parts.push(nameRefOf(token));
			if (!p.isPunct('.') || p.peek(1).kind !== 'word') break;
			p.advance();
		}
		const first = parts[0];
		const builtin =
			parts.length === 1 && first && !first.bracketed
				? (BUILTIN_TYPES.get(first.name.toLowerCase()) ?? null)
				: null;
		return {
			kind: 'TypeRef',
			span: parts.length ? p.spanFrom(start) : emptySpanAt(start.span.start),
			name: parts.map((part) => part.name).join('.'),
			parts,
			builtin,
		};
	}
}
