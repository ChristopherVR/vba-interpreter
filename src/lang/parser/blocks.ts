import type { LabelRef, LabelStatement, Statement } from '../ast/statements';
import { emptySpanAt } from '../span';
import type { BlockKind, ParserState } from './cursor';

/** A statement that ends or divides a block, or starts the next procedure. */
export type Terminator =
	| 'elseif'
	| 'else'
	| 'endif'
	| 'case'
	| 'endselect'
	| 'next'
	| 'loop'
	| 'wend'
	| 'endwith'
	| 'endsub'
	| 'endfunction'
	| 'endproperty'
	| 'procedure'
	| 'endtype'
	| 'endenum';

const END_TARGETS: Readonly<Record<string, Terminator>> = {
	if: 'endif',
	select: 'endselect',
	with: 'endwith',
	sub: 'endsub',
	function: 'endfunction',
	property: 'endproperty',
	type: 'endtype',
	enum: 'endenum',
};
const MODIFIERS = new Set(['public', 'private', 'friend', 'static', 'global']);

/** Whether a `Sub`, `Function` or `Property Get/Let/Set` header starts `ahead` tokens on. */
function procedureKeywordAt(p: ParserState, ahead: number): boolean {
	if (p.isWord('sub', ahead) || p.isWord('function', ahead)) return true;
	return (
		p.isWord('property', ahead) &&
		(p.isWord('get', ahead + 1) || p.isWord('let', ahead + 1) || p.isWord('set', ahead + 1))
	);
}

/** Whether a procedure header (with optional scope and `Static`) starts here. */
export function procedureStartsHere(p: ParserState): boolean {
	let ahead = 0;
	while (ahead < 2) {
		const token = p.peek(ahead);
		if (token.kind !== 'word' || !MODIFIERS.has(token.lower) || token.bracketed) break;
		ahead++;
	}
	return procedureKeywordAt(p, ahead);
}

/** The terminator at the current token, if any. */
export function terminatorAt(p: ParserState): Terminator | null {
	const token = p.token;
	if (token.kind !== 'word' || token.bracketed || token.suffix !== null) return null;
	switch (token.lower) {
		case 'elseif':
		case 'else':
		case 'endif':
		case 'case':
		case 'next':
		case 'loop':
		case 'wend':
			return token.lower;
		case 'end': {
			const next = p.peek(1);
			return next.kind === 'word' && !next.bracketed ? (END_TARGETS[next.lower] ?? null) : null;
		}
	}
	return procedureStartsHere(p) ? 'procedure' : null;
}

function accepts(block: BlockKind, terminator: Terminator): boolean {
	switch (block) {
		case 'if':
			return terminator === 'elseif' || terminator === 'else' || terminator === 'endif';
		case 'select':
			return terminator === 'case' || terminator === 'endselect';
		case 'for':
			return terminator === 'next';
		case 'do':
			return terminator === 'loop';
		case 'while':
			return terminator === 'wend';
		case 'with':
			return terminator === 'endwith';
		case 'procedure':
			return (
				terminator === 'endsub' ||
				terminator === 'endfunction' ||
				terminator === 'endproperty' ||
				terminator === 'procedure'
			);
	}
}

const STRAY: Readonly<Record<Terminator, string>> = {
	elseif: 'Else without If',
	else: 'Else without If',
	endif: 'End If without block If',
	case: 'Case without Select Case',
	endselect: 'End Select without Select Case',
	next: 'Next without For',
	loop: 'Loop without Do',
	wend: 'Wend without While',
	endwith: 'End With without With',
	endsub: 'End Sub without Sub',
	endfunction: 'End Function without Function',
	endproperty: 'End Property without Property',
	procedure: 'Expected: End Sub',
	endtype: 'End Type without Type',
	endenum: 'End Enum without Enum',
};

/** The message for a terminator no open block accepts (`Loop without Do`). */
export function strayMessage(terminator: Terminator): string {
	return STRAY[terminator];
}

/** Whether an enclosing block accepts `terminator`, so the current block should stop there. */
export function enclosingAccepts(p: ParserState, terminator: Terminator): boolean {
	return p.blocks.some((block) => accepts(block, terminator));
}

/** Whether a label definition (`Name:` or a line number) starts here. */
export function labelStartsHere(p: ParserState): boolean {
	const token = p.token;
	if (!token.lineStart) return false;
	if (token.kind === 'number') return token.radix === 10 && token.integral && token.suffix === null;
	return (
		token.kind === 'word' &&
		token.suffix === null &&
		(token.keyword === null || token.bracketed) &&
		p.isPunct(':', 1)
	);
}

/** Parses a label definition at the start of a line; the `:` after it is consumed. */
export function parseLabel(p: ParserState): LabelStatement {
	const token = p.advance();
	const isLineNumber = token.kind === 'number';
	const name = isLineNumber ? token.text : token.kind === 'word' ? token.name : token.text;
	const label: LabelRef = { kind: 'LabelRef', span: token.span, name, isLineNumber };
	p.eatPunct(':');
	return { kind: 'Label', span: p.spanFrom(token), label };
}

/** Parses a label reference after `GoTo`, `GoSub`, `Resume` or `On ... GoTo`. */
export function parseLabelRef(p: ParserState): LabelRef {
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

/**
 * Parses statements until a terminator that this or an enclosing block accepts. A terminator no
 * block accepts (`Loop` without `Do`) is reported and skipped.
 */
export function parseBlock(p: ParserState, kind: BlockKind): Statement[] {
	p.enter();
	p.blocks.push(kind);
	const body: Statement[] = [];
	try {
		for (;;) {
			p.skipSeparators();
			if (p.token.kind === 'eof') break;
			if (labelStartsHere(p)) {
				body.push(parseLabel(p));
				continue;
			}
			const terminator = terminatorAt(p);
			if (terminator) {
				if (enclosingAccepts(p, terminator)) break;
				const start = p.token;
				p.skipToStatementEnd();
				p.error('block-mismatch', strayMessage(terminator), p.spanFrom(start));
				body.push({ kind: 'InvalidStatement', span: p.spanFrom(start) });
				continue;
			}
			const statement = p.parseStatement(p);
			if (statement) body.push(statement);
		}
	} finally {
		p.blocks.pop();
		p.leave();
	}
	return body;
}

/** Consumes `End <word>` (or `EndIf`) when it is the given terminator. */
export function eatEnd(p: ParserState, terminator: Terminator): boolean {
	if (terminatorAt(p) !== terminator) return false;
	const first = p.advance();
	if (first.kind === 'word' && first.lower === 'end') p.advance();
	return true;
}
