import type {
	DeclareStatement,
	DefTypeStatement,
	EnumDeclaration,
	EnumMember,
	EventDeclaration,
	ImplementsStatement,
	LetterRange,
	OptionStatement,
	Scope,
	TypeDeclaration,
	TypeMember,
} from '../ast/declarations';
import type { Token } from '../tokens';
import { eatEnd, terminatorAt } from './blocks';
import type { ParserState } from './cursor';
import { parseExpression, parseTypeRef } from './expressions';
import { parseAsClause, parseBounds, parseNameRef, parseParameters } from './declarations';

/** Skips separators and reports what is left on a member line of a `Type` or `Enum`. */
function endMemberLine(p: ParserState): void {
	if (!p.atStatementEnd()) {
		p.expected('end of statement');
		p.skipToStatementEnd();
	}
	p.skipSeparators();
}

export function parseType(p: ParserState, start: Token, scope: Scope | null): TypeDeclaration {
	p.advance();
	const name = parseNameRef(p);
	const members: TypeMember[] = [];
	endMemberLine(p);
	while (!eatEnd(p, 'endtype')) {
		if (p.token.kind === 'eof' || terminatorAt(p) === 'procedure') {
			p.error('block-mismatch', 'Expected: End Type', start.span);
			break;
		}
		const begin = p.token;
		const memberName = parseNameRef(p);
		let dimensions = null;
		if (p.isPunct('(')) {
			const open = p.advance();
			const bounds = parseBounds(p);
			dimensions = { kind: 'ArrayDimensions' as const, span: p.spanFrom(open), bounds };
		}
		const asClause = parseAsClause(p);
		if (!asClause) p.expected('As');
		members.push({
			kind: 'TypeMember',
			span: p.spanFrom(begin),
			name: memberName,
			dimensions,
			asClause,
		});
		endMemberLine(p);
	}
	return { kind: 'TypeDeclaration', span: p.spanFrom(start), scope, name, members };
}

export function parseEnum(p: ParserState, start: Token, scope: Scope | null): EnumDeclaration {
	p.advance();
	const name = parseNameRef(p);
	const members: EnumMember[] = [];
	endMemberLine(p);
	while (!eatEnd(p, 'endenum')) {
		if (p.token.kind === 'eof' || terminatorAt(p) === 'procedure') {
			p.error('block-mismatch', 'Expected: End Enum', start.span);
			break;
		}
		const begin = p.token;
		const memberName = parseNameRef(p);
		const value = p.eatPunct('=') ? parseExpression(p) : null;
		members.push({ kind: 'EnumMember', span: p.spanFrom(begin), name: memberName, value });
		endMemberLine(p);
	}
	return { kind: 'EnumDeclaration', span: p.spanFrom(start), scope, name, members };
}

function parseStringToken(p: ParserState, what: string): string {
	const token = p.token;
	if (token.kind === 'string') {
		p.advance();
		return token.value;
	}
	p.expected(what);
	return '';
}

export function parseDeclare(p: ParserState, start: Token, scope: Scope | null): DeclareStatement {
	p.advance();
	const ptrSafe = p.eatWord('ptrsafe') !== null;
	const procedureKind = p.eatWord('sub') ? 'Sub' : p.eatWord('function') ? 'Function' : null;
	if (!procedureKind) p.expected('Sub or Function');
	const name = parseNameRef(p);
	const cdecl = p.eatWord('cdecl') !== null;
	p.expectWord('lib', 'Lib');
	const lib = parseStringToken(p, 'string constant');
	const alias = p.eatWord('alias') ? parseStringToken(p, 'string constant') : null;
	const parameters = parseParameters(p);
	const returnType = parseAsClause(p);
	return {
		kind: 'DeclareStatement',
		span: p.spanFrom(start),
		scope,
		ptrSafe,
		cdecl,
		procedureKind: procedureKind ?? 'Sub',
		name,
		lib,
		alias,
		parameters,
		returnType,
	};
}

export function parseEvent(p: ParserState, start: Token, scope: Scope | null): EventDeclaration {
	p.advance();
	const name = parseNameRef(p);
	const parameters = parseParameters(p);
	return { kind: 'EventDeclaration', span: p.spanFrom(start), scope, name, parameters };
}

export function parseImplements(p: ParserState): ImplementsStatement {
	const start = p.advance();
	return { kind: 'ImplementsStatement', span: p.spanFrom(start), type: parseTypeRef(p) };
}

const DEF_TYPES: Readonly<Record<string, DefTypeStatement['type']>> = {
	defbool: 'Boolean',
	defbyte: 'Byte',
	defcur: 'Currency',
	defdate: 'Date',
	defdbl: 'Double',
	defint: 'Integer',
	deflng: 'Long',
	deflnglng: 'LongLong',
	deflngptr: 'LongPtr',
	defobj: 'Object',
	defsng: 'Single',
	defstr: 'String',
	defvar: 'Variant',
	defdec: 'Decimal',
};

export function isDefType(lower: string): boolean {
	return lower in DEF_TYPES;
}

export function parseDefType(p: ParserState): DefTypeStatement {
	const start = p.advance();
	const type = DEF_TYPES[start.kind === 'word' ? start.lower : ''] ?? 'Variant';
	const ranges: LetterRange[] = [];
	const letter = (): string => {
		const token = p.token;
		if (token.kind === 'word' && token.name.length === 1 && /[A-Za-z]/.test(token.name)) {
			p.advance();
			return token.name.toUpperCase();
		}
		p.expected('letter');
		return 'A';
	};
	do {
		const begin = p.token;
		const from = letter();
		const to = p.eatPunct('-') ? letter() : from;
		ranges.push({ kind: 'LetterRange', span: p.spanFrom(begin), from, to });
	} while (p.eatPunct(','));
	return { kind: 'DefTypeStatement', span: p.spanFrom(start), type, ranges };
}

export function parseOption(p: ParserState): OptionStatement {
	const start = p.advance();
	if (p.eatWord('explicit')) return { kind: 'OptionExplicit', span: p.spanFrom(start) };
	if (p.eatWord('base')) {
		const token = p.token;
		if (token.kind === 'number' && (token.value === 0 || token.value === 1) && token.integral) {
			p.advance();
			return { kind: 'OptionBase', span: p.spanFrom(start), base: token.value };
		}
		p.expected('0 or 1');
		return { kind: 'OptionBase', span: p.spanFrom(start), base: 0 };
	}
	if (p.eatWord('compare')) {
		const mode = p.eatWord('binary')
			? 'Binary'
			: p.eatWord('text')
				? 'Text'
				: p.eatWord('database')
					? 'Database'
					: null;
		if (!mode) p.expected('Binary or Text');
		return { kind: 'OptionCompare', span: p.spanFrom(start), mode: mode ?? 'Binary' };
	}
	if (p.eatWord('private')) {
		p.expectWord('module', 'Module');
		return { kind: 'OptionPrivateModule', span: p.spanFrom(start) };
	}
	p.expected('Base or Compare or Explicit or Private');
	return { kind: 'OptionExplicit', span: p.spanFrom(start) };
}
