import type { ModuleMember, ProcedureDeclaration, Scope } from '../ast/declarations';
import type { Token } from '../tokens';
import { labelStartsHere, procedureStartsHere, strayMessage, terminatorAt } from './blocks';
import { NestingLimit, type ParserState } from './cursor';
import { parseAttribute, parseConst, parseVariableDeclaration } from './declarations';
import {
	isDefType,
	parseDeclare,
	parseDefType,
	parseEnum,
	parseEvent,
	parseImplements,
	parseOption,
	parseType,
} from './module-declarations';
import { parseProcedure } from './procedures';
import { parseStatement } from './statements';

const SCOPES: Readonly<Record<string, Scope>> = {
	public: 'Public',
	private: 'Private',
	global: 'Global',
	friend: 'Friend',
};

function invalid(
	p: ParserState,
	start: Token,
	message: string,
	code: 'invalid-outside-procedure' | 'block-mismatch' | 'expected',
): null {
	p.skipToStatementEnd();
	p.error(code, message, p.spanFrom(start));
	return null;
}

/** Parses one module-level item, or reports it and returns null. */
function parseMember(p: ParserState): ModuleMember | null {
	const start = p.token;
	if (start.kind !== 'word' || start.bracketed || labelStartsHere(p))
		return invalid(p, start, 'Invalid outside procedure', 'invalid-outside-procedure');
	const terminator = terminatorAt(p);
	if (terminator && terminator !== 'procedure')
		return invalid(p, start, strayMessage(terminator), 'block-mismatch');
	let scope: Scope | null = null;
	let isStatic = false;
	for (let i = 0; i < 2; i++) {
		const word = p.token;
		if (word.kind !== 'word' || word.bracketed) break;
		if (scope === null && word.lower in SCOPES) {
			scope = SCOPES[word.lower] ?? null;
			p.advance();
		} else if (!isStatic && word.lower === 'static' && procedureStartsHere(p)) {
			isStatic = true;
			p.advance();
		} else break;
	}
	const token = p.token;
	const lower = token.kind === 'word' && !token.bracketed ? token.lower : '';
	if (lower === 'sub' || lower === 'function' || (lower === 'property' && procedureStartsHere(p))) {
		const procedureScope = scope === 'Global' ? 'Public' : (scope as ProcedureDeclaration['scope']);
		return parseProcedure(p, start, procedureScope, isStatic);
	}
	switch (lower) {
		case 'dim':
			p.advance();
			return parseVariableDeclaration(p, start, 'Dim');
		case 'const':
			return parseConst(p, start, scope);
		case 'type':
			return parseType(p, start, scope);
		case 'enum':
			return parseEnum(p, start, scope);
		case 'declare':
			return parseDeclare(p, start, scope);
		case 'event':
			return parseEvent(p, start, scope);
		case 'implements':
			return parseImplements(p);
		case 'option':
			return parseOption(p);
		case 'attribute':
			return parseAttribute(p);
		case 'static':
			return invalid(p, start, 'Invalid outside procedure', 'invalid-outside-procedure');
	}
	if (scope !== null && scope !== 'Friend') return parseVariableDeclaration(p, start, scope);
	if (isDefType(lower)) return parseDefType(p);
	return invalid(p, start, 'Invalid outside procedure', 'invalid-outside-procedure');
}

/** Parses the members of a module up to the end of the tokens. */
export function parseModuleMembers(p: ParserState): ModuleMember[] {
	p.parseStatement = parseStatement;
	const members: ModuleMember[] = [];
	for (;;) {
		p.skipSeparators();
		if (p.token.kind === 'eof') return members;
		const start = p.token;
		try {
			const member = parseMember(p);
			if (member) members.push(member);
		} catch (error) {
			if (!(error instanceof NestingLimit)) throw error;
			p.error('too-complex', 'Expression too complex', start.span);
			p.skipToStatementEnd();
		}
		if (!p.atStatementEnd() && terminatorAt(p) !== 'procedure') {
			p.expected('end of statement');
			p.skipToStatementEnd();
		}
		if (p.token === start) p.advance();
	}
}
