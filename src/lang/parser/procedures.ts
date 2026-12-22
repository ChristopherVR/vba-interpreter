import type { AttributeStatement, ProcedureDeclaration, ProcedureKind } from '../ast/declarations';
import type { Statement } from '../ast/statements';
import type { Token } from '../tokens';
import { ParserPart } from './part';
import { type Terminator, terminatorAt } from './terminators';

const END_OF: Readonly<Record<'Sub' | 'Function' | 'Property', Terminator>> = {
	Sub: 'endsub',
	Function: 'endfunction',
	Property: 'endproperty',
};

/** The most parameters a procedure can declare. */
const MAX_PARAMETERS = 60;

/** `Sub`, `Function` and `Property` procedures ([MS-VBAL] 5.3.1). */
export class ProcedureParser extends ParserPart {
	/** Parses a procedure whose `Sub`, `Function` or `Property` keyword is current. */
	parse(
		start: Token,
		scope: ProcedureDeclaration['scope'],
		isStatic: boolean,
	): ProcedureDeclaration {
		const p = this.p;
		const { declarations, blocks } = this.parser;
		const keyword = p.advance();
		let procedureKind: ProcedureKind = 'Sub';
		let family: 'Sub' | 'Function' | 'Property' = 'Sub';
		if (keyword.kind === 'word' && keyword.lower === 'function')
			procedureKind = family = 'Function';
		else if (keyword.kind === 'word' && keyword.lower === 'property') {
			family = 'Property';
			const accessor = p.advance();
			procedureKind =
				accessor.kind === 'word' && accessor.lower === 'let'
					? 'PropertyLet'
					: accessor.kind === 'word' && accessor.lower === 'set'
						? 'PropertySet'
						: 'PropertyGet';
		}
		const name = declarations.nameRef('identifier');
		const parameters = declarations.parameters();
		const extra = parameters[MAX_PARAMETERS];
		if (extra && !p.basic) p.error('too-many-arguments', 'Too many arguments', extra.span);
		const returnType = declarations.asClause();
		if (
			returnType &&
			(procedureKind === 'Sub' ||
				procedureKind === 'PropertyLet' ||
				procedureKind === 'PropertySet')
		)
			p.error('unexpected', 'Expected: end of statement', returnType.span);
		if (!p.atStatementEnd()) {
			p.expected('end of statement');
			p.skipToStatementEnd();
		}
		const statements = blocks.parse('procedure');
		let endSpan = null;
		const terminator = terminatorAt(p);
		if (terminator === 'endsub' || terminator === 'endfunction' || terminator === 'endproperty') {
			const endStart = p.token;
			if (terminator !== END_OF[family])
				p.error('block-mismatch', `Expected: End ${family}`, endStart.span);
			blocks.eatEnd(terminator);
			endSpan = p.spanFrom(endStart);
		} else p.error('block-mismatch', `Expected: End ${family}`, start.span);
		const attributes: AttributeStatement[] = [];
		const body: Statement[] = [];
		for (const statement of statements) {
			if (statement.kind === 'AttributeStatement') attributes.push(statement);
			else body.push(statement);
		}
		return {
			kind: 'ProcedureDeclaration',
			span: p.spanFrom(start),
			procedureKind,
			scope,
			isStatic,
			name,
			parameters,
			returnType,
			body,
			attributes,
			endSpan,
		};
	}
}
