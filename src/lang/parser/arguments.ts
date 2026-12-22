import type { Argument, Expression, NameRef } from '../ast/expressions';
import { emptySpanAt } from '../span';
import { nameRefOf } from './names';
import { ParserPart } from './part';

/** Argument lists ([MS-VBAL] 5.6.16.8): positional, omitted, named (`name:=`) and `ByVal`. */
export class ArgumentParser extends ParserPart {
	/**
	 * Parses arguments: inside parentheses up to `)` when `parenthesised`, else up to the end of
	 * the statement. Omitted arguments (`f(1, , 3)`) are kept with a null value; an omitted last
	 * argument (`f(1, )`) is reported as the Syntax error VBA gives. `fileNumbers` allows `#n`
	 * arguments (`Input(5, #1)`).
	 */
	list(parenthesised: boolean, fileNumbers = false): Argument[] {
		const p = this.p;
		const args: Argument[] = [];
		let named = false;
		if (parenthesised && p.eatPunct(')')) return args;
		const atListEnd = () => (parenthesised ? p.isPunct(')') || p.atLineEnd() : p.atStatementEnd());
		do {
			const start = p.token;
			if (p.isPunct(',') || atListEnd()) {
				// VBA rejects an omitted last argument (`F(1, )`, `Foo 1,`) with a Syntax error.
				if (args.length > 0 && atListEnd())
					p.error('unexpected', 'Syntax error', emptySpanAt(start.span.start));
				else if (named && !p.basic) p.expected('named parameter');
				const span = emptySpanAt(start.span.start);
				args.push({ kind: 'Argument', span, value: null, name: null, byVal: false });
				continue;
			}
			let name: NameRef | null = null;
			if (start.kind === 'word' && p.isPunct(':=', 1)) {
				name = nameRefOf(start);
				p.advance();
				p.advance();
				named = true;
			} else if (named && !p.basic) p.expected('named parameter');
			const byVal = p.eatWord('byval') !== null;
			const value =
				fileNumbers && p.isPunct('#') ? this.#fileNumber() : this.parser.expressions.parse();
			args.push({ kind: 'Argument', span: p.spanFrom(start), value, name, byVal });
		} while (p.eatPunct(','));
		if (parenthesised) p.expectPunct(')');
		return args;
	}

	/** `#n` as an argument of `Input` or `InputB`. */
	#fileNumber(): Expression {
		const p = this.p;
		const start = p.advance();
		const expression = p.nested(() => this.parser.expressions.postfix());
		return { kind: 'FileNumber', span: p.spanFrom(start), expression };
	}
}
