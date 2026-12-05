import type { AttributeStatement, ProcedureDeclaration, ProcedureKind } from '../ast/declarations';
import type { Statement } from '../ast/statements';
import type { Token } from '../tokens';
import { type Terminator, eatEnd, parseBlock, terminatorAt } from './blocks';
import type { ParserState } from './cursor';
import { parseAsClause, parseNameRef, parseParameters } from './declarations';

const END_OF: Readonly<Record<'Sub' | 'Function' | 'Property', Terminator>> = {
	Sub: 'endsub',
	Function: 'endfunction',
	Property: 'endproperty',
};

/** Parses a procedure whose `Sub`, `Function` or `Property` keyword is current. */
export function parseProcedure(
	p: ParserState,
	start: Token,
	scope: ProcedureDeclaration['scope'],
	isStatic: boolean,
): ProcedureDeclaration {
	const keyword = p.advance();
	let procedureKind: ProcedureKind = 'Sub';
	let family: 'Sub' | 'Function' | 'Property' = 'Sub';
	if (keyword.kind === 'word' && keyword.lower === 'function') procedureKind = family = 'Function';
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
	const name = parseNameRef(p, 'identifier');
	const parameters = parseParameters(p);
	const returnType = parseAsClause(p);
	if (
		returnType &&
		(procedureKind === 'Sub' || procedureKind === 'PropertyLet' || procedureKind === 'PropertySet')
	)
		p.error('unexpected', 'Expected: end of statement', returnType.span);
	if (!p.atStatementEnd()) {
		p.expected('end of statement');
		p.skipToStatementEnd();
	}
	const statements = parseBlock(p, 'procedure');
	let endSpan = null;
	const terminator = terminatorAt(p);
	if (terminator === 'endsub' || terminator === 'endfunction' || terminator === 'endproperty') {
		const endStart = p.token;
		if (terminator !== END_OF[family])
			p.error('block-mismatch', `Expected: End ${family}`, endStart.span);
		eatEnd(p, terminator);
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
