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
import type { NameRef } from '../ast/expressions';
import type { Token, WordToken } from '../tokens';
import { nameRefOf } from './names';
import { ParserPart } from './part';
import { terminatorAt } from './terminators';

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

/** Whether `lower` is a `DefType` keyword (`DefInt`, `DefStr`, ...). */
export function isDefType(lower: string): boolean {
	return lower in DEF_TYPES;
}

/** Module-level declarations: `Type`, `Enum`, `Declare`, `Event`, `Implements`, `DefType`, `Option`. */
export class ModuleDeclarationParser extends ParserPart {
	typeDeclaration(start: Token, scope: Scope | null): TypeDeclaration {
		const p = this.p;
		const declarations = this.parser.declarations;
		const name = this.#header();
		const members: TypeMember[] = [];
		for (const loop = p.loop(); loop.continues();) {
			if (this.#atEnd('endtype', start, 'Expected: End Type')) break;
			const begin = p.token;
			const memberName = this.#reservedMemberName() ?? declarations.nameRef();
			let dimensions = null;
			if (p.isPunct('(')) {
				const open = p.advance();
				const bounds = declarations.bounds();
				dimensions = { kind: 'ArrayDimensions' as const, span: p.spanFrom(open), bounds };
			}
			const asClause = declarations.asClause();
			if (!asClause) p.expected('As');
			const span = p.spanFrom(begin);
			members.push({ kind: 'TypeMember', span, name: memberName, dimensions, asClause });
			this.#endMemberLine();
		}
		return { kind: 'TypeDeclaration', span: p.spanFrom(start), scope, name, members };
	}

	/** Whether a record's element named with a keyword starts here (`Type As Long`, `Next(2) As Long`). */
	#reservedMemberStarts(): boolean {
		const p = this.p;
		const token = p.token;
		if (p.basic || token.kind !== 'word' || token.keyword === null) return false;
		return p.isWord('as', 1) || p.isPunct('(', 1);
	}

	/** The name of an element that is a keyword ([MS-VBAL] 5.2.3.3), else null. */
	#reservedMemberName(): NameRef | null {
		if (!this.#reservedMemberStarts()) return null;
		return nameRefOf(this.p.advance() as WordToken);
	}

	enumDeclaration(start: Token, scope: Scope | null): EnumDeclaration {
		const p = this.p;
		const name = this.#header();
		const members: EnumMember[] = [];
		for (const loop = p.loop(); loop.continues();) {
			if (this.#atEnd('endenum', start, 'Expected: End Enum')) break;
			const begin = p.token;
			const memberName = this.parser.declarations.nameRef();
			const value = p.eatPunct('=') ? this.parser.expressions.parse() : null;
			members.push({ kind: 'EnumMember', span: p.spanFrom(begin), name: memberName, value });
			this.#endMemberLine();
		}
		return { kind: 'EnumDeclaration', span: p.spanFrom(start), scope, name, members };
	}

	/** The `Type` or `Enum` keyword and name, and the rest of that line. */
	#header() {
		this.p.advance();
		const name = this.parser.declarations.nameRef();
		this.#endMemberLine();
		return name;
	}

	/** Consumes the `End Type`/`End Enum`, or reports a block that runs into a procedure or the end. */
	#atEnd(terminator: 'endtype' | 'endenum', start: Token, message: string): boolean {
		const p = this.p;
		if (terminator === 'endtype' && this.#reservedMemberStarts()) return false;
		if (this.parser.blocks.eatEnd(terminator)) return true;
		if (p.token.kind !== 'eof' && terminatorAt(p) !== 'procedure') return false;
		p.error('block-mismatch', message, start.span);
		return true;
	}

	/** Reports what is left on a member line of a `Type` or `Enum` and skips the separators. */
	#endMemberLine(): void {
		const p = this.p;
		if (!p.atStatementEnd()) {
			p.expected('end of statement');
			p.skipToStatementEnd();
		}
		p.skipSeparators();
	}

	#stringConstant(what: string): string {
		const p = this.p;
		const token = p.token;
		if (token.kind === 'string') {
			p.advance();
			return token.value;
		}
		p.expected(what);
		return '';
	}

	declare(start: Token, scope: Scope | null): DeclareStatement {
		const p = this.p;
		const declarations = this.parser.declarations;
		p.advance();
		const ptrSafe = p.eatWord('ptrsafe') !== null;
		const procedureKind = p.eatWord('sub') ? 'Sub' : p.eatWord('function') ? 'Function' : null;
		if (!procedureKind) p.expected('Sub or Function');
		const name = declarations.nameRef();
		const cdecl = p.eatWord('cdecl') !== null;
		p.expectWord('lib', 'Lib');
		const lib = this.#stringConstant('string constant');
		const alias = p.eatWord('alias') ? this.#stringConstant('string constant') : null;
		const parameters = declarations.parameters();
		const returnType = declarations.asClause();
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

	event(start: Token, scope: Scope | null): EventDeclaration {
		const p = this.p;
		p.advance();
		const name = this.parser.declarations.nameRef();
		const parameters = this.parser.declarations.parameters();
		return { kind: 'EventDeclaration', span: p.spanFrom(start), scope, name, parameters };
	}

	implementsStatement(): ImplementsStatement {
		const p = this.p;
		const start = p.advance();
		const type = this.parser.expressions.typeRef();
		return { kind: 'ImplementsStatement', span: p.spanFrom(start), type };
	}

	defType(): DefTypeStatement {
		const p = this.p;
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

	option(): OptionStatement {
		const p = this.p;
		const start = p.advance();
		if (p.eatWord('explicit')) return { kind: 'OptionExplicit', span: p.spanFrom(start) };
		if (p.eatWord('base')) {
			const token = p.token;
			const base = token.kind === 'number' && token.integral ? token.value : -1;
			if (base === 0 || base === 1) p.advance();
			else p.expected('0 or 1');
			return { kind: 'OptionBase', span: p.spanFrom(start), base: base === 1 ? 1 : 0 };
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
}
