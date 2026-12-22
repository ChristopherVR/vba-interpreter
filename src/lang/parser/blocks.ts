import type { InvalidStatement, LabelRef, LabelStatement, Statement } from '../ast/statements';
import type { VbaDiagnosticCode } from '../diagnostics';
import { emptySpanAt } from '../span';
import type { Token } from '../tokens';
import type { BlockKind } from './cursor';
import { ParserPart } from './part';
import { type Terminator, enclosingAccepts, strayMessage, terminatorAt } from './terminators';

/** Statement lists, labels and the recovery shared by every block. */
export class BlockParser extends ParserPart {
	/**
	 * Parses statements until a terminator that this or an enclosing block accepts. A terminator no
	 * block accepts (`Loop` without `Do`) is reported and skipped.
	 */
	parse(kind: BlockKind): Statement[] {
		const p = this.p;
		p.enter();
		p.blocks.push(kind);
		const body: Statement[] = [];
		try {
			for (const loop = p.loop(); loop.continues();) {
				p.skipSeparators();
				if (p.token.kind === 'eof') break;
				if (this.labelStartsHere()) {
					body.push(this.label());
					continue;
				}
				const terminator = terminatorAt(p);
				if (terminator && enclosingAccepts(p, terminator)) break;
				if (terminator) body.push(this.skipInvalid(strayMessage(terminator, p), 'block-mismatch'));
				else {
					const statement = this.parser.statements.parse();
					if (statement) body.push(statement);
				}
			}
		} finally {
			p.blocks.pop();
			p.leave();
		}
		return body;
	}

	/**
	 * Reports the statement at the cursor and skips it, always consuming at least one token. The
	 * one recovery every block and statement list uses.
	 */
	skipInvalid(
		message: string,
		code: VbaDiagnosticCode,
		start: Token = this.p.token,
	): InvalidStatement {
		const p = this.p;
		p.skipStatement();
		p.error(code, message, p.spanFrom(start));
		return { kind: 'InvalidStatement', span: p.spanFrom(start) };
	}

	/** Consumes `End <word>` (or `EndIf`) when it is the given terminator. */
	eatEnd(terminator: Terminator): boolean {
		const p = this.p;
		if (terminatorAt(p) !== terminator) return false;
		const first = p.advance();
		if (first.kind === 'word' && first.lower === 'end') p.advance();
		return true;
	}

	/** Whether a label definition (`Name:` or a line number) starts here. */
	labelStartsHere(): boolean {
		const p = this.p;
		const token = p.token;
		if (!token.lineStart) return false;
		if (token.kind === 'number')
			return token.radix === 10 && token.integral && token.suffix === null;
		return (
			token.kind === 'word' &&
			token.suffix === null &&
			(token.keyword === null || token.bracketed) &&
			p.isPunct(':', 1)
		);
	}

	/** Parses a label definition at the start of a line; the `:` after it is consumed. */
	label(): LabelStatement {
		const p = this.p;
		const token = p.advance();
		const isLineNumber = token.kind === 'number';
		const name = isLineNumber ? token.text : token.kind === 'word' ? token.name : token.text;
		const label: LabelRef = { kind: 'LabelRef', span: token.span, name, isLineNumber };
		p.eatPunct(':');
		return { kind: 'Label', span: p.spanFrom(token), label };
	}

	/** Parses a label reference after `GoTo`, `GoSub`, `Resume` or `On ... GoTo`. */
	labelRef(): LabelRef {
		const p = this.p;
		const token = p.token;
		if (token.kind === 'number' && token.integral && token.radix === 10) {
			p.advance();
			return { kind: 'LabelRef', span: token.span, name: token.text, isLineNumber: true };
		}
		if (token.kind === 'word') {
			p.advance();
			return { kind: 'LabelRef', span: token.span, name: token.name, isLineNumber: false };
		}
		p.expected('label');
		return { kind: 'LabelRef', span: emptySpanAt(token.span.start), name: '', isLineNumber: false };
	}
}
