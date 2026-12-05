import type {
	ArrayBound,
	ArrayDimensions,
	AsClause,
	AttributeStatement,
	ConstantDeclarator,
	ConstDeclaration,
	Parameter,
	Scope,
	VariableDeclaration,
	VariableDeclarator,
} from '../ast/declarations';
import type { Expression, NameRef } from '../ast/expressions';
import { emptySpanAt } from '../span';
import type { ParserState } from './cursor';
import { nameRefOf, parseExpression, parseTypeRef } from './expressions';

/** Parses a declared name. A reserved word is reported but kept, so parsing can go on. */
export function parseNameRef(p: ParserState, what = 'identifier'): NameRef {
	const token = p.token;
	if (token.kind === 'word') {
		if (token.keyword !== null) p.error('expected', `Expected: ${what}`, token.span);
		p.advance();
		return nameRefOf(token);
	}
	p.expected(what);
	return {
		kind: 'NameRef',
		span: emptySpanAt(token.span.start),
		name: '',
		suffix: null,
		bracketed: false,
	};
}

/** Parses `As [New] Type [* length] [()]` when the current word is `As`. */
export function parseAsClause(p: ParserState): AsClause | null {
	const start = p.token;
	if (!p.eatWord('as')) return null;
	const isNew = p.eatWord('new') !== null;
	const type = parseTypeRef(p);
	const fixedLength = p.eatPunct('*') ? parseExpression(p) : null;
	let isArray = false;
	if (p.isPunct('(') && p.isPunct(')', 1)) {
		p.advance();
		p.advance();
		isArray = true;
	}
	return { kind: 'AsClause', span: p.spanFrom(start), type, isNew, fixedLength, isArray };
}

/** Parses the bounds inside `( ... )`, the `(` already consumed, up to and including `)`. */
export function parseBounds(p: ParserState): ArrayBound[] {
	const bounds: ArrayBound[] = [];
	if (p.eatPunct(')')) return bounds;
	do {
		const start = p.token;
		const first = parseExpression(p);
		let lower: Expression | null = null;
		let upper = first;
		if (p.eatWord('to')) {
			lower = first;
			upper = parseExpression(p);
		}
		bounds.push({ kind: 'ArrayBound', span: p.spanFrom(start), lower, upper });
	} while (p.eatPunct(','));
	p.expectPunct(')');
	return bounds;
}

function parseDimensions(p: ParserState): ArrayDimensions | null {
	const start = p.token;
	if (!p.eatPunct('(')) return null;
	const bounds = parseBounds(p);
	return { kind: 'ArrayDimensions', span: p.spanFrom(start), bounds };
}

/** Parses the declarators of `Dim`, `Static`, `Private`, `Public` or `Global`, the keyword consumed. */
export function parseVariableDeclaration(
	p: ParserState,
	start: { span: VariableDeclaration['span'] },
	keyword: VariableDeclaration['keyword'],
): VariableDeclaration {
	const declarators: VariableDeclarator[] = [];
	do {
		const begin = p.token;
		const withEvents = p.eatWord('withevents') !== null;
		const name = parseNameRef(p);
		const dimensions = parseDimensions(p);
		const asClause = parseAsClause(p);
		declarators.push({
			kind: 'VariableDeclarator',
			span: p.spanFrom(begin),
			name,
			withEvents,
			dimensions,
			asClause,
		});
	} while (p.eatPunct(','));
	return { kind: 'VariableDeclaration', span: p.spanFrom(start.span), keyword, declarators };
}

/** Parses `Const a [As T] = value, ...`, the `Const` keyword current. */
export function parseConst(
	p: ParserState,
	start: { span: ConstDeclaration['span'] },
	scope: Scope | null,
): ConstDeclaration {
	p.advance();
	const declarators: ConstantDeclarator[] = [];
	do {
		const begin = p.token;
		const name = parseNameRef(p);
		const asClause = parseAsClause(p);
		p.expectPunct('=');
		const value = parseExpression(p);
		declarators.push({
			kind: 'ConstantDeclarator',
			span: p.spanFrom(begin),
			name,
			asClause,
			value,
		});
	} while (p.eatPunct(','));
	return { kind: 'ConstDeclaration', span: p.spanFrom(start.span), scope, declarators };
}

/** Parses a parenthesised parameter list when `(` is current; an absent list is empty. */
export function parseParameters(p: ParserState): Parameter[] {
	const parameters: Parameter[] = [];
	if (!p.eatPunct('(')) return parameters;
	if (p.eatPunct(')')) return parameters;
	do {
		const start = p.token;
		const optional = p.eatWord('optional') !== null;
		const passing = p.eatWord('byval') ? 'ByVal' : p.eatWord('byref') ? 'ByRef' : null;
		const paramArray = p.eatWord('paramarray') !== null;
		const name = parseNameRef(p);
		let isArray = false;
		if (p.isPunct('(')) {
			p.advance();
			p.expectPunct(')');
			isArray = true;
		}
		const asClause = parseAsClause(p);
		const defaultValue = p.eatPunct('=') ? parseExpression(p) : null;
		if (defaultValue && !optional)
			p.error('unexpected', 'Only Optional parameters can have a default value', p.spanFrom(start));
		parameters.push({
			kind: 'Parameter',
			span: p.spanFrom(start),
			name,
			optional,
			passing,
			paramArray,
			isArray,
			asClause,
			defaultValue,
		});
	} while (p.eatPunct(','));
	p.expectPunct(')');
	return parameters;
}

/** Parses `Attribute Name[.Member] = value[, value]`, the keyword current. */
export function parseAttribute(p: ParserState): AttributeStatement {
	const start = p.advance();
	const parts: string[] = [];
	do {
		const token = p.token;
		if (token.kind !== 'word') {
			p.expected('identifier');
			break;
		}
		p.advance();
		parts.push(token.name);
	} while (p.eatPunct('.'));
	p.expectPunct('=');
	const values: Expression[] = [];
	do values.push(parseExpression(p));
	while (p.eatPunct(','));
	return { kind: 'AttributeStatement', span: p.spanFrom(start), name: parts.join('.'), values };
}
