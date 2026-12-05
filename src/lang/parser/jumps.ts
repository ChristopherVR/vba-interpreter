import type { Expression } from '../ast/expressions';
import type {
	EraseStatement,
	ExitStatement,
	GoToStatement,
	LabelRef,
	OnErrorStatement,
	OnGoToStatement,
	RaiseEventStatement,
	ReDimClause,
	ReDimStatement,
	ResumeStatement,
	Statement,
} from '../ast/statements';
import { parseLabelRef } from './blocks';
import type { ParserState } from './cursor';
import { parseAsClause, parseBounds, parseNameRef } from './declarations';
import { parseArgumentList, parseExpression, parseMemberName, parsePostfix } from './expressions';

const EXIT_TARGETS = {
	do: 'Do',
	for: 'For',
	function: 'Function',
	property: 'Property',
	sub: 'Sub',
} as const;

export function parseExit(p: ParserState): ExitStatement {
	const start = p.advance();
	const token = p.token;
	const target =
		token.kind === 'word' && !token.bracketed
			? EXIT_TARGETS[token.lower as keyof typeof EXIT_TARGETS]
			: undefined;
	if (target) p.advance();
	else p.expected('Do or For or Sub or Function or Property');
	return { kind: 'Exit', span: p.spanFrom(start), target: target ?? 'Sub' };
}

export function parseGoTo(p: ParserState, kind: 'GoTo' | 'GoSub'): GoToStatement {
	const start = p.advance();
	const label = parseLabelRef(p);
	return { kind, span: p.spanFrom(start), label };
}

export function parseOn(p: ParserState): OnErrorStatement | OnGoToStatement {
	const start = p.advance();
	const local = p.eatWord('local') !== null;
	if (local || p.isWord('error')) {
		p.expectWord('error', 'Error');
		if (p.eatWord('resume')) {
			p.expectWord('next', 'Next');
			return { kind: 'OnError', span: p.spanFrom(start), local, action: 'resumeNext', label: null };
		}
		p.expectWord('goto', 'GoTo');
		const token = p.token;
		if (token.kind === 'number' && token.value === 0 && token.integral) {
			p.advance();
			return { kind: 'OnError', span: p.spanFrom(start), local, action: 'disable', label: null };
		}
		if (p.isPunct('-')) {
			const one = p.peek(1);
			p.advance();
			if (one.kind === 'number' && one.value === 1) p.advance();
			else p.expected('1');
			return { kind: 'OnError', span: p.spanFrom(start), local, action: 'clear', label: null };
		}
		const label = parseLabelRef(p);
		return { kind: 'OnError', span: p.spanFrom(start), local, action: 'goto', label };
	}
	const selector = parseExpression(p);
	const gosub = p.isWord('gosub');
	if (!p.eatWord('goto') && !p.eatWord('gosub')) p.expected('GoTo or GoSub');
	const labels: LabelRef[] = [];
	do labels.push(parseLabelRef(p));
	while (p.eatPunct(','));
	return { kind: 'OnGoTo', span: p.spanFrom(start), selector, gosub, labels };
}

export function parseResume(p: ParserState): ResumeStatement {
	const start = p.advance();
	if (p.atStatementEnd())
		return { kind: 'Resume', span: p.spanFrom(start), action: 'retry', label: null };
	if (p.eatWord('next'))
		return { kind: 'Resume', span: p.spanFrom(start), action: 'next', label: null };
	const token = p.token;
	if (token.kind === 'number' && token.value === 0 && token.integral) {
		p.advance();
		return { kind: 'Resume', span: p.spanFrom(start), action: 'retry', label: null };
	}
	return { kind: 'Resume', span: p.spanFrom(start), action: 'label', label: parseLabelRef(p) };
}

/** The array a `ReDim` names: a variable, or a member of one, before its bounds. */
function parseReDimTarget(p: ParserState): Expression {
	const token = p.token;
	let target: Expression;
	if (token.kind === 'punct' && token.value === '.') {
		p.advance();
		target = {
			kind: 'MemberAccess',
			span: p.spanFrom(token),
			object: null,
			member: parseMemberName(p),
		};
	} else {
		const name = parseNameRef(p);
		target = { kind: 'Name', span: name.span, name };
	}
	while (p.isPunct('.')) {
		p.advance();
		const member = parseMemberName(p);
		target = { kind: 'MemberAccess', span: p.spanFrom(token), object: target, member };
	}
	return target;
}

export function parseReDim(p: ParserState): ReDimStatement {
	const start = p.advance();
	const preserve = p.eatWord('preserve') !== null;
	const clauses: ReDimClause[] = [];
	do {
		const begin = p.token;
		const target = parseReDimTarget(p);
		let bounds: ReDimClause['bounds'] = [];
		if (p.expectPunct('(')) bounds = parseBounds(p);
		const asClause = parseAsClause(p);
		clauses.push({ kind: 'ReDimClause', span: p.spanFrom(begin), target, bounds, asClause });
	} while (p.eatPunct(','));
	return { kind: 'ReDim', span: p.spanFrom(start), preserve, clauses };
}

export function parseErase(p: ParserState): EraseStatement {
	const start = p.advance();
	const targets: Expression[] = [];
	do targets.push(parsePostfix(p));
	while (p.eatPunct(','));
	return { kind: 'Erase', span: p.spanFrom(start), targets };
}

export function parseRaiseEvent(p: ParserState): RaiseEventStatement {
	const start = p.advance();
	const name = parseNameRef(p);
	const args = p.eatPunct('(') ? parseArgumentList(p, true) : [];
	return { kind: 'RaiseEvent', span: p.spanFrom(start), name, args };
}

/** `LSet a = b`, `RSet a = b`. */
export function parseLSet(p: ParserState, kind: 'LSet' | 'RSet'): Statement {
	const start = p.advance();
	const target = parsePostfix(p);
	p.expectPunct('=');
	const value = parseExpression(p);
	return { kind, span: p.spanFrom(start), target, value };
}

/** `Name old As new`, the `Name` word current. */
export function parseName(p: ParserState): Statement {
	const start = p.advance();
	const oldPath = parseExpression(p);
	p.expectWord('as', 'As');
	const newPath = parseExpression(p);
	return { kind: 'Name', span: p.spanFrom(start), oldPath, newPath };
}

/** `Error n`, the `Error` word current. */
export function parseErrorStatement(p: ParserState): Statement {
	const start = p.advance();
	return { kind: 'Error', span: p.spanFrom(start), number: parseExpression(p) };
}

/** `Set target = value` or `Let target = value`. */
export function parseSetLet(p: ParserState, assignment: 'Let' | 'Set'): Statement {
	const start = p.advance();
	const target = parsePostfix(p);
	p.expectPunct('=');
	const value = parseExpression(p);
	return {
		kind: 'Assignment',
		span: p.spanFrom(start),
		assignment,
		explicitLet: assignment === 'Let',
		target,
		value,
	};
}
