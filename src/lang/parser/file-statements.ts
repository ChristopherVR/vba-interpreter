import type { Expression } from '../ast/expressions';
import type { OpenStatement, OutputItem, Statement } from '../ast/statements';
import type { ParserState } from './cursor';
import { parseExpression, parsePostfix } from './expressions';

/** A file number, `#n` or `n`; the statement keeps the number expression without the `#`. */
export function parseFileNumber(p: ParserState): Expression {
	p.eatPunct('#');
	return parseExpression(p);
}

/** Parses a `Print`/`Write` list: values, `Spc(n)`, `Tab[(n)]`, separated by `;` or `,`. */
export function parseOutputList(p: ParserState): OutputItem[] {
	const items: OutputItem[] = [];
	while (!p.atStatementEnd()) {
		const start = p.token;
		const before = p.index;
		let form: OutputItem['form'] = 'value';
		let value: Expression | null = null;
		if (p.isWord('spc') && p.isPunct('(', 1)) {
			p.advance();
			p.advance();
			form = 'spc';
			value = parseExpression(p);
			p.expectPunct(')');
		} else if (p.isWord('tab')) {
			p.advance();
			form = 'tab';
			if (p.eatPunct('(')) {
				value = parseExpression(p);
				p.expectPunct(')');
			}
		} else if (!p.isPunct(';') && !p.isPunct(',')) value = parseExpression(p);
		const separator = p.eatPunct(';') ? ';' : p.eatPunct(',') ? ',' : null;
		items.push({ kind: 'OutputItem', span: p.spanFrom(start), form, value, separator });
		if (p.index === before) break;
	}
	return items;
}

function expectComma(p: ParserState): void {
	p.expectPunct(',');
}

const OPEN_MODES = {
	append: 'Append',
	binary: 'Binary',
	input: 'Input',
	output: 'Output',
	random: 'Random',
} as const;

function parseOpen(p: ParserState): OpenStatement {
	const start = p.advance();
	const path = parseExpression(p);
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
	const fileNumber = parseFileNumber(p);
	let recordLength: Expression | null = null;
	if (p.eatWord('len')) {
		p.expectPunct('=');
		recordLength = parseExpression(p);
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

/** Parses a file statement whose keyword is current, or returns null when it is not one. */
export function parseFileStatement(p: ParserState, lower: string): Statement | null {
	const start = p.token;
	switch (lower) {
		case 'open':
			return parseOpen(p);
		case 'close': {
			p.advance();
			const fileNumbers: Expression[] = [];
			if (!p.atStatementEnd())
				do fileNumbers.push(parseFileNumber(p));
				while (p.eatPunct(','));
			return { kind: 'Close', span: p.spanFrom(start), fileNumbers };
		}
		case 'print': {
			p.advance();
			if (!p.isPunct('#')) p.expected('#');
			const fileNumber = parseFileNumber(p);
			const items = p.eatPunct(',') ? parseOutputList(p) : [];
			return { kind: 'Print', span: p.spanFrom(start), channel: 'file', fileNumber, items };
		}
		case 'write': {
			p.advance();
			const fileNumber = parseFileNumber(p);
			const items = p.eatPunct(',') ? parseOutputList(p) : [];
			return { kind: 'Write', span: p.spanFrom(start), fileNumber, items };
		}
		case 'input': {
			p.advance();
			const fileNumber = parseFileNumber(p);
			expectComma(p);
			const targets: Expression[] = [];
			do targets.push(parsePostfix(p));
			while (p.eatPunct(','));
			return { kind: 'Input', span: p.spanFrom(start), fileNumber, targets };
		}
		case 'line': {
			p.advance();
			p.expectWord('input', 'Input');
			const fileNumber = parseFileNumber(p);
			expectComma(p);
			return { kind: 'LineInput', span: p.spanFrom(start), fileNumber, target: parsePostfix(p) };
		}
		case 'get':
		case 'put': {
			p.advance();
			const fileNumber = parseFileNumber(p);
			expectComma(p);
			const recordNumber = p.isPunct(',') ? null : parseExpression(p);
			expectComma(p);
			const target = parseExpression(p);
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
			const fileNumber = parseFileNumber(p);
			expectComma(p);
			return { kind: 'Seek', span: p.spanFrom(start), fileNumber, position: parseExpression(p) };
		}
		case 'lock':
		case 'unlock': {
			p.advance();
			const fileNumber = parseFileNumber(p);
			let from: Expression | null = null;
			let to: Expression | null = null;
			if (p.eatPunct(',')) {
				if (!p.isWord('to')) from = parseExpression(p);
				if (p.eatWord('to')) to = parseExpression(p);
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
			const fileNumber = parseFileNumber(p);
			expectComma(p);
			return { kind: 'Width', span: p.spanFrom(start), fileNumber, width: parseExpression(p) };
		}
	}
	return null;
}

/** `Debug.Print items`, with `Debug` current. */
export function parseDebugPrint(p: ParserState): Statement {
	const start = p.advance();
	p.advance();
	p.advance();
	return {
		kind: 'Print',
		span: p.spanFrom(start),
		channel: 'debug',
		fileNumber: null,
		items: parseOutputList(p),
	};
}
