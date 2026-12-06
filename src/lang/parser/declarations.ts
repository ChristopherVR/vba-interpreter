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
import { nameRefOf } from './names';
import { ParserPart } from './part';

/** Declarations inside and outside procedures: variables, constants, parameters, attributes. */
export class DeclarationParser extends ParserPart {
	/** Parses a declared name. A reserved word is reported but kept, so parsing can go on. */
	nameRef(what = 'identifier'): NameRef {
		const p = this.p;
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
	asClause(): AsClause | null {
		const p = this.p;
		const start = p.token;
		if (!p.eatWord('as')) return null;
		const isNew = p.eatWord('new') !== null;
		const type = this.parser.expressions.typeRef();
		const fixedLength = p.eatPunct('*') ? this.parser.expressions.parse() : null;
		let isArray = false;
		if (p.isPunct('(') && p.isPunct(')', 1)) {
			p.advance();
			p.advance();
			isArray = true;
		}
		return { kind: 'AsClause', span: p.spanFrom(start), type, isNew, fixedLength, isArray };
	}

	/** Parses the bounds inside `( ... )`, the `(` already consumed, up to and including `)`. */
	bounds(): ArrayBound[] {
		const p = this.p;
		const bounds: ArrayBound[] = [];
		if (p.eatPunct(')')) return bounds;
		do {
			const start = p.token;
			const first = this.parser.expressions.parse();
			let lower: Expression | null = null;
			let upper = first;
			if (p.eatWord('to')) {
				lower = first;
				upper = this.parser.expressions.parse();
			}
			bounds.push({ kind: 'ArrayBound', span: p.spanFrom(start), lower, upper });
		} while (p.eatPunct(','));
		p.expectPunct(')');
		return bounds;
	}

	#dimensions(): ArrayDimensions | null {
		const p = this.p;
		const start = p.token;
		if (!p.eatPunct('(')) return null;
		const bounds = this.bounds();
		return { kind: 'ArrayDimensions', span: p.spanFrom(start), bounds };
	}

	/** Parses the declarators of `Dim`, `Static`, `Private`, `Public` or `Global`, the keyword consumed. */
	variables(
		start: { span: VariableDeclaration['span'] },
		keyword: VariableDeclaration['keyword'],
	): VariableDeclaration {
		const p = this.p;
		const declarators: VariableDeclarator[] = [];
		do {
			const begin = p.token;
			const withEvents = p.eatWord('withevents') !== null;
			const name = this.nameRef();
			const dimensions = this.#dimensions();
			const asClause = this.asClause();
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
	constants(start: { span: ConstDeclaration['span'] }, scope: Scope | null): ConstDeclaration {
		const p = this.p;
		p.advance();
		const declarators: ConstantDeclarator[] = [];
		do {
			const begin = p.token;
			const name = this.nameRef();
			const asClause = this.asClause();
			p.expectPunct('=');
			const value = this.parser.expressions.parse();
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
	parameters(): Parameter[] {
		const p = this.p;
		const parameters: Parameter[] = [];
		if (!p.eatPunct('(')) return parameters;
		if (p.eatPunct(')')) return parameters;
		do {
			const start = p.token;
			const optional = p.eatWord('optional') !== null;
			const passing = p.eatWord('byval') ? 'ByVal' : p.eatWord('byref') ? 'ByRef' : null;
			const paramArray = p.eatWord('paramarray') !== null;
			const name = this.nameRef();
			let isArray = false;
			if (p.isPunct('(')) {
				p.advance();
				p.expectPunct(')');
				isArray = true;
			}
			const asClause = this.asClause();
			const defaultValue = p.eatPunct('=') ? this.parser.expressions.parse() : null;
			if (defaultValue && !optional)
				p.error(
					'unexpected',
					'Only Optional parameters can have a default value',
					p.spanFrom(start),
				);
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
	attribute(): AttributeStatement {
		const p = this.p;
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
		do values.push(this.parser.expressions.parse());
		while (p.eatPunct(','));
		return { kind: 'AttributeStatement', span: p.spanFrom(start), name: parts.join('.'), values };
	}
}
