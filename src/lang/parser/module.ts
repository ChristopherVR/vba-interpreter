import type { ModuleMember, ProcedureDeclaration, Scope } from '../ast/declarations';
import { NestingLimit } from './cursor';
import { isDefType } from './module-declarations';
import { ParserPart } from './part';
import { procedureStartsHere, strayMessage, terminatorAt } from './terminators';

const SCOPES: Readonly<Record<string, Scope>> = {
	public: 'Public',
	private: 'Private',
	global: 'Global',
	friend: 'Friend',
};

const OUTSIDE = 'Invalid outside procedure';

/** The module body ([MS-VBAL] 4.2): declarations, options, attributes and procedures. */
export class ModuleParser extends ParserPart {
	compatible = false;
	#seenSupport = false;

	/** Parses the members of a module up to the end of the tokens. */
	parseMembers(basic = false): ModuleMember[] {
		this.parser.basic = basic;
		let inOptions = true;
		const p = this.p;
		p.basic = basic;
		const members: ModuleMember[] = [];
		for (const loop = p.loop(); loop.continues();) {
			p.skipSeparators();
			if (p.token.kind === 'eof') break;
			const start = p.token;
			if (basic && this.#basicOption(inOptions)) continue;
			if (!p.isWord('option')) inOptions = false;
			try {
				const member = this.#member();
				if (member) members.push(member);
			} catch (error) {
				if (!(error instanceof NestingLimit)) throw error;
				this.parser.blocks.skipInvalid('Expression too complex', 'too-complex', start);
			}
			if (!p.atStatementEnd() && terminatorAt(p) !== 'procedure') {
				p.expected('end of statement');
				p.skipStatement();
			}
			p.statementOnLine = !p.afterSeparator();
		}
		return members;
	}

	/** The host chooses plain Basic. Its header can confirm that choice, never switch it. */
	#basicOption(inOptions: boolean): boolean {
		const p = this.p;
		if (!p.isWord('option')) return false;
		const compatible = p.isWord('compatible', 1);
		if (!compatible && !p.isWord('vbasupport', 1)) return false;
		const start = p.advance();
		const option = p.advance();
		const duplicate = compatible ? this.compatible : this.#seenSupport;
		const last = compatible ? option : p.token;
		if (compatible) this.compatible = true;
		else {
			this.#seenSupport = true;
			if (last.kind === 'number' && last.text === '0') p.advance();
			else p.expected('0');
		}
		if (
			!inOptions ||
			duplicate ||
			!start.lineStart ||
			last.span.start.line !== start.span.start.line
		)
			p.error('invalid-header', 'Expected a single Basic option in the module header', start.span);
		if (!p.atLineEnd()) {
			p.expected('end of line');
			p.skipStatement();
		}
		return true;
	}

	/** Parses one module-level item, or reports it and returns null. */
	#member(): ModuleMember | null {
		const p = this.p;
		const { blocks, declarations, moduleDeclarations } = this.parser;
		const start = p.token;
		const invalid = (message: string, code: 'invalid-outside-procedure' | 'block-mismatch') => {
			blocks.skipInvalid(message, code, start);
			return null;
		};
		if (start.kind !== 'word' || start.bracketed || blocks.labelStartsHere())
			return invalid(OUTSIDE, 'invalid-outside-procedure');
		const terminator = terminatorAt(p);
		if (terminator && terminator !== 'procedure')
			return invalid(strayMessage(terminator, p), 'block-mismatch');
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
		if (
			lower === 'sub' ||
			lower === 'function' ||
			(lower === 'property' && procedureStartsHere(p))
		) {
			p.checkFirstOnLine();
			const procedureScope =
				scope === 'Global' ? 'Public' : (scope as ProcedureDeclaration['scope']);
			return this.parser.procedures.parse(start, procedureScope, isStatic);
		}
		switch (lower) {
			case 'dim':
				p.advance();
				return declarations.variables(start, 'Dim');
			case 'const':
				return declarations.constants(start, scope);
			case 'type':
				return moduleDeclarations.typeDeclaration(start, scope);
			case 'enum':
				return moduleDeclarations.enumDeclaration(start, scope);
			case 'declare':
				return moduleDeclarations.declare(start, scope);
			case 'event':
				return moduleDeclarations.event(start, scope);
			case 'implements':
				return moduleDeclarations.implementsStatement();
			case 'option':
				return moduleDeclarations.option();
			case 'attribute':
				return declarations.attribute();
			case 'static':
				return invalid(OUTSIDE, 'invalid-outside-procedure');
		}
		if (scope !== null && scope !== 'Friend') return declarations.variables(start, scope);
		if (isDefType(lower)) return moduleDeclarations.defType();
		return invalid(OUTSIDE, 'invalid-outside-procedure');
	}
}
