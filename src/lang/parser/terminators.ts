// The words that end or divide a block, and which open block accepts each one.
import type { BlockKind, TokenCursor } from './cursor';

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

const ACCEPTED: Readonly<Record<BlockKind, ReadonlySet<Terminator>>> = {
	if: new Set(['elseif', 'else', 'endif']),
	select: new Set(['case', 'endselect']),
	for: new Set(['next']),
	do: new Set(['loop']),
	while: new Set(['wend']),
	with: new Set(['endwith']),
	procedure: new Set(['endsub', 'endfunction', 'endproperty', 'procedure']),
};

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

/** Whether a `Sub`, `Function` or `Property Get/Let/Set` header starts `ahead` tokens on. */
function procedureKeywordAt(p: TokenCursor, ahead: number): boolean {
	if (p.isWord('sub', ahead) || p.isWord('function', ahead)) return true;
	return (
		p.isWord('property', ahead) &&
		(p.isWord('get', ahead + 1) || p.isWord('let', ahead + 1) || p.isWord('set', ahead + 1))
	);
}

/** Whether a procedure header (with optional scope and `Static`) starts here. */
export function procedureStartsHere(p: TokenCursor): boolean {
	let ahead = 0;
	while (ahead < 2) {
		const token = p.peek(ahead);
		if (token.kind !== 'word' || !MODIFIERS.has(token.lower) || token.bracketed) break;
		ahead++;
	}
	return procedureKeywordAt(p, ahead);
}

/** The terminator at the current token, if any. */
export function terminatorAt(p: TokenCursor): Terminator | null {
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

/** The message for the terminator at the cursor when no open block accepts it (`Loop without Do`). */
export function strayMessage(terminator: Terminator, p: TokenCursor): string {
	if (terminator === 'case' && p.isWord('else', 1)) return 'Case Else outside Select Case';
	return STRAY[terminator];
}

/** Whether an enclosing block accepts `terminator`, so the current block should stop there. */
export function enclosingAccepts(p: TokenCursor, terminator: Terminator): boolean {
	return p.blocks.some((block) => ACCEPTED[block].has(terminator));
}
