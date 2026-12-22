import type { Expression } from '../ast/expressions';
import type { OpenStatement, OutputItem, Statement } from '../ast/statements';
import { ParserPart } from './part';

const OPEN_MODES = {
	append: 'Append',
	binary: 'Binary',
	input: 'Input',
	output: 'Output',
	random: 'Random',
} as const;

/** File statements ([MS-VBAL] 5.4.5): `Open`, `Close`, `Print #`, `Write #`, `Input #`, `Get`... */
export class FileStatementParser extends ParserPart {
	/** A file number, `#n` or `n`; the statement keeps the number expression without the `#`. */
	#fileNumber(): Expression {
		this.p.eatPunct('#');
		return this.#expression();
	}

	/** A file number whose `#` the syntax requires (a marked file number, [MS-VBAL] 5.4.5.1). */
	#markedFileNumber(): Expression {
		if (!this.p.isPunct('#') && !this.parser.basic) this.p.expected('#');
		return this.#fileNumber();
	}

	#expression(): Expression {
		return this.parser.expressions.parse();
	}

	/** Parses a `Print`/`Write` list: values, `Spc(n)`, `Tab[(n)]`, separated by `;` or `,`. */
	#outputList(): OutputItem[] {
		const p = this.p;
		const items: OutputItem[] = [];
		for (const loop = p.loop(); !p.atStatementEnd() && loop.continues();) {
			const start = p.token;
			const before = p.consumed;
			let form: OutputItem['form'] = 'value';
			let value: Expression | null = null;
			if (p.isWord('spc') && p.isPunct('(', 1)) {
				p.advance();
				p.advance();
				form = 'spc';
				value = this.#expression();
				p.expectPunct(')');
			} else if (p.isWord('tab')) {
				p.advance();
				form = 'tab';
				if (p.eatPunct('(')) {
					value = this.#expression();
					p.expectPunct(')');
				}
			} else if (!p.isPunct(';') && !p.isPunct(',')) value = this.#expression();
			const separator = p.eatPunct(';') ? ';' : p.eatPunct(',') ? ',' : null;
			items.push({ kind: 'OutputItem', span: p.spanFrom(start), form, value, separator });
			// An item that is not an expression has been reported; the statement check skips it.
			if (p.consumed === before) break;
		}
		return items;
	}

	#open(): OpenStatement {
		const p = this.p;
		const start = p.advance();
		const path = this.#expression();
		let mode: OpenStatement['mode'] = null;
		if (p.eatWord('for')) {
			const token = p.token;
			mode =
				token.kind === 'word' ? (OPEN_MODES[token.lower as keyof typeof OPEN_MODES] ?? null) : null;
			if (mode) p.advance();
			else p.expected('Append or Binary or Input or Output or Random');
		}
		let access: OpenStatement['access'] = null;
		if (p.eatWord('access')) {
			if (p.eatWord('read')) access = p.eatWord('write') ? 'ReadWrite' : 'Read';
			else if (p.eatWord('write')) access = 'Write';
			else p.expected('Read or Write');
		}
		let lock: OpenStatement['lock'] = null;
		if (p.eatWord('shared')) lock = 'Shared';
		else if (p.eatWord('lock')) {
			if (p.eatWord('read')) lock = p.eatWord('write') ? 'LockReadWrite' : 'LockRead';
			else if (p.eatWord('write')) lock = 'LockWrite';
			else p.expected('Read or Write');
		}
		p.expectWord('as', 'As');
		const fileNumber = this.#fileNumber();
		let recordLength: Expression | null = null;
		if (p.eatWord('len')) {
			p.expectPunct('=');
			recordLength = this.#expression();
		}
		return {
			kind: 'Open',
			span: p.spanFrom(start),
			path,
			mode,
			access,
			lock,
			fileNumber,
			recordLength,
		};
	}

	/** Parses the file statement whose keyword (`lower`) is current. */
	parse(lower: string): Statement {
		const p = this.p;
		const start = p.token;
		switch (lower) {
			case 'open':
				return this.#open();
			case 'close': {
				p.advance();
				const fileNumbers: Expression[] = [];
				if (!p.atStatementEnd())
					do fileNumbers.push(this.#fileNumber());
					while (p.eatPunct(','));
				return { kind: 'Close', span: p.spanFrom(start), fileNumbers };
			}
			case 'print': {
				p.advance();
				if (!p.isPunct('#')) p.expected('#');
				const fileNumber = this.#fileNumber();
				const items = p.eatPunct(',') ? this.#outputList() : [];
				return { kind: 'Print', span: p.spanFrom(start), channel: 'file', fileNumber, items };
			}
			case 'write': {
				p.advance();
				const fileNumber = this.#markedFileNumber();
				const items = p.eatPunct(',') ? this.#outputList() : [];
				return { kind: 'Write', span: p.spanFrom(start), fileNumber, items };
			}
			case 'input': {
				p.advance();
				const fileNumber = this.#markedFileNumber();
				p.expectPunct(',');
				const targets: Expression[] = [];
				do targets.push(this.parser.expressions.postfix());
				while (p.eatPunct(','));
				return { kind: 'Input', span: p.spanFrom(start), fileNumber, targets };
			}
			case 'line': {
				p.advance();
				p.expectWord('input', 'Input');
				const fileNumber = this.#markedFileNumber();
				p.expectPunct(',');
				const target = this.parser.expressions.postfix();
				return { kind: 'LineInput', span: p.spanFrom(start), fileNumber, target };
			}
			case 'get':
			case 'put': {
				p.advance();
				const fileNumber = this.#fileNumber();
				p.expectPunct(',');
				const recordNumber = p.isPunct(',') ? null : this.#expression();
				p.expectPunct(',');
				const target = this.#expression();
				return {
					kind: lower === 'get' ? 'Get' : 'Put',
					span: p.spanFrom(start),
					fileNumber,
					recordNumber,
					target,
				};
			}
			case 'seek': {
				p.advance();
				const fileNumber = this.#fileNumber();
				p.expectPunct(',');
				const position = this.#expression();
				return { kind: 'Seek', span: p.spanFrom(start), fileNumber, position };
			}
			case 'lock':
			case 'unlock': {
				p.advance();
				const fileNumber = this.#fileNumber();
				let from: Expression | null = null;
				let to: Expression | null = null;
				if (p.eatPunct(',')) {
					if (!p.isWord('to')) from = this.#expression();
					if (p.eatWord('to')) to = this.#expression();
				}
				return {
					kind: lower === 'lock' ? 'Lock' : 'Unlock',
					span: p.spanFrom(start),
					fileNumber,
					from,
					to,
				};
			}
			case 'width': {
				p.advance();
				const fileNumber = this.#markedFileNumber();
				p.expectPunct(',');
				const width = this.#expression();
				return { kind: 'Width', span: p.spanFrom(start), fileNumber, width };
			}
		}
		return this.parser.blocks.skipInvalid('Syntax error', 'unexpected');
	}

	/** `Debug.Print items`, with `Debug` current. */
	debugPrint(): Statement {
		const p = this.p;
		const start = p.advance();
		p.advance();
		p.advance();
		const items = this.#outputList();
		return { kind: 'Print', span: p.spanFrom(start), channel: 'debug', fileNumber: null, items };
	}
}
