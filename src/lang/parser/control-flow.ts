import type { Expression } from '../ast/expressions';
import type {
	CaseClause,
	CaseTest,
	DoLoopStatement,
	ForEachStatement,
	ForStatement,
	IfBranch,
	IfStatement,
	LoopCondition,
	SelectCaseStatement,
	Statement,
	WhileStatement,
	WithStatement,
} from '../ast/statements';
import type { Token, WordToken } from '../tokens';
import { eatEnd, enclosingAccepts, parseBlock, parseLabelRef, terminatorAt } from './blocks';
import type { ParserState } from './cursor';
import { parseExpression, parsePostfix } from './expressions';

/** Statements on one line, separated by `:`, up to the line end or the `Else` of a single-line If. */
function parseLineStatements(p: ParserState): Statement[] {
	const body: Statement[] = [];
	const first = p.token;
	if (first.kind === 'number' && first.integral) {
		// `If x Then 100` jumps to line 100.
		const label = parseLabelRef(p);
		body.push({ kind: 'GoTo', span: label.span, label });
	}
	for (;;) {
		while (p.eatPunct(':'));
		if (p.atLineEnd() || p.isWord('else')) return body;
		const before = p.index;
		const statement = p.parseStatement(p);
		if (statement) body.push(statement);
		if (p.index === before) return body;
	}
}

export function parseIf(p: ParserState): IfStatement {
	p.enter();
	try {
		return parseIfBody(p);
	} finally {
		p.leave();
	}
}

function parseIfBody(p: ParserState): IfStatement {
	const start = p.advance();
	const condition = parseExpression(p);
	p.expectWord('then', 'Then');
	if (!p.atLineEnd()) {
		p.singleLineIf++;
		try {
			const body = parseLineStatements(p);
			const branch: IfBranch = { kind: 'IfBranch', span: p.spanFrom(start), condition, body };
			const elseBody = p.eatWord('else') ? parseLineStatements(p) : null;
			return {
				kind: 'If',
				span: p.spanFrom(start),
				form: 'singleLine',
				branches: [branch],
				elseBody,
			};
		} finally {
			p.singleLineIf--;
		}
	}
	const saved = p.singleLineIf;
	p.singleLineIf = 0;
	try {
		const branches: IfBranch[] = [
			{ kind: 'IfBranch', span: p.spanFrom(start), condition, body: parseBlock(p, 'if') },
		];
		let elseBody: Statement[] | null = null;
		for (;;) {
			const terminator = terminatorAt(p);
			if (terminator === 'elseif' && elseBody === null) {
				const branchStart = p.advance();
				const branchCondition = parseExpression(p);
				p.expectWord('then', 'Then');
				const body = parseBlock(p, 'if');
				branches.push({
					kind: 'IfBranch',
					span: p.spanFrom(branchStart),
					condition: branchCondition,
					body,
				});
			} else if (terminator === 'else' && elseBody === null) {
				p.advance();
				elseBody = parseBlock(p, 'if');
			} else if (eatEnd(p, 'endif')) {
				break;
			} else {
				if (terminator === 'elseif' || terminator === 'else') {
					p.error('block-mismatch', 'Else without If', p.token.span);
					p.advance();
					p.skipToStatementEnd();
					continue;
				}
				p.error('block-mismatch', 'Block If without End If', start.span);
				break;
			}
		}
		return { kind: 'If', span: p.spanFrom(start), form: 'block', branches, elseBody };
	} finally {
		p.singleLineIf = saved;
	}
}

const COMPARISONS = new Set(['=', '<>', '<', '>', '<=', '>=']);

function parseCaseTests(p: ParserState): CaseTest[] {
	const tests: CaseTest[] = [];
	do {
		const start = p.token;
		const hadIs = p.eatWord('is') !== null;
		const token = p.token;
		if (token.kind === 'punct' && COMPARISONS.has(token.value)) {
			p.advance();
			const value = parseExpression(p);
			const operator = token.value as '=' | '<>' | '<' | '>' | '<=' | '>=';
			tests.push({ kind: 'CaseIs', span: p.spanFrom(start), operator, value });
			continue;
		}
		if (hadIs) p.expected('comparison operator');
		const value = parseExpression(p);
		if (p.eatWord('to')) {
			const to = parseExpression(p);
			tests.push({ kind: 'CaseRange', span: p.spanFrom(start), from: value, to });
		} else tests.push({ kind: 'CaseValue', span: p.spanFrom(start), value });
	} while (p.eatPunct(','));
	return tests;
}

export function parseSelect(p: ParserState): SelectCaseStatement {
	const start = p.advance();
	p.expectWord('case', 'Case');
	const subject = parseExpression(p);
	const cases: CaseClause[] = [];
	let elseBody: Statement[] | null = null;
	const saved = p.singleLineIf;
	p.singleLineIf = 0;
	if (!p.atStatementEnd()) {
		p.expected('end of statement');
		p.skipToStatementEnd();
	}
	try {
		for (;;) {
			p.skipSeparators();
			const terminator = terminatorAt(p);
			if (terminator === 'case') {
				const caseStart = p.advance();
				if (p.eatWord('else')) {
					if (elseBody !== null)
						p.error('block-mismatch', 'Case Else already given', caseStart.span);
					elseBody = parseBlock(p, 'select');
					continue;
				}
				const tests = parseCaseTests(p);
				if (elseBody !== null) p.error('block-mismatch', 'Case after Case Else', caseStart.span);
				const body = parseBlock(p, 'select');
				cases.push({ kind: 'CaseClause', span: p.spanFrom(caseStart), tests, body });
			} else if (eatEnd(p, 'endselect')) {
				break;
			} else if (p.token.kind === 'eof' || (terminator && enclosingAccepts(p, terminator))) {
				p.error('block-mismatch', 'Select Case without End Select', start.span);
				break;
			} else {
				const bad = p.token;
				p.skipToStatementEnd();
				p.error('expected', 'Expected: Case', p.spanFrom(bad));
			}
		}
	} finally {
		p.singleLineIf = saved;
	}
	return { kind: 'SelectCase', span: p.spanFrom(start), subject, cases, elseBody };
}

/** Consumes the `Next [counter]` that closes a `For`; `Next j, i` leaves a `Next i` for the outer loop. */
function parseNext(p: ParserState, start: Token): { counter: Expression | null; shared: boolean } {
	if (terminatorAt(p) !== 'next') {
		p.error('block-mismatch', 'For without Next', start.span);
		return { counter: null, shared: false };
	}
	const next = p.advance() as WordToken;
	const shared = next.synthetic === true;
	if (p.atStatementEnd()) return { counter: null, shared };
	const counter = parsePostfix(p);
	const comma = p.token;
	if (comma.kind === 'punct' && comma.value === ',') {
		const synthetic: WordToken = {
			kind: 'word',
			text: comma.text,
			span: comma.span,
			spaceBefore: comma.spaceBefore,
			afterContinuation: comma.afterContinuation,
			lineStart: false,
			name: 'Next',
			lower: 'next',
			suffix: null,
			bracketed: false,
			keyword: 'next',
			synthetic: true,
		};
		p.tokens[p.index] = synthetic;
	}
	return { counter, shared };
}

export function parseFor(p: ParserState): ForStatement | ForEachStatement {
	const start = p.advance();
	if (p.eatWord('each')) {
		const element = parsePostfix(p);
		p.expectWord('in', 'In');
		const collection = parseExpression(p);
		const body = parseBlock(p, 'for');
		const next = parseNext(p, start);
		return {
			kind: 'ForEach',
			span: p.spanFrom(start),
			element,
			collection,
			body,
			nextCounter: next.counter,
			sharedNext: next.shared,
		};
	}
	const counter = parsePostfix(p);
	p.expectPunct('=');
	const from = parseExpression(p);
	p.expectWord('to', 'To');
	const to = parseExpression(p);
	const step = p.eatWord('step') ? parseExpression(p) : null;
	const body = parseBlock(p, 'for');
	const next = parseNext(p, start);
	return {
		kind: 'For',
		span: p.spanFrom(start),
		counter,
		start: from,
		end: to,
		step,
		body,
		nextCounter: next.counter,
		sharedNext: next.shared,
	};
}

function parseLoopCondition(p: ParserState, position: 'pre' | 'post'): LoopCondition | null {
	const token = p.token;
	const mode = p.isWord('while') ? 'While' : p.isWord('until') ? 'Until' : null;
	if (!mode) return null;
	p.advance();
	const expression = parseExpression(p);
	return { kind: 'LoopCondition', span: p.spanFrom(token), mode, position, expression };
}

export function parseDo(p: ParserState): DoLoopStatement {
	const start = p.advance();
	let condition = parseLoopCondition(p, 'pre');
	const body = parseBlock(p, 'do');
	if (terminatorAt(p) === 'loop') {
		const loop = p.advance();
		const post = parseLoopCondition(p, 'post');
		if (post && condition)
			p.error('unexpected', 'Do and Loop cannot both have a condition', loop.span);
		condition ??= post;
	} else p.error('block-mismatch', 'Do without Loop', start.span);
	return { kind: 'DoLoop', span: p.spanFrom(start), condition, body };
}

export function parseWhile(p: ParserState): WhileStatement {
	const start = p.advance();
	const condition = parseExpression(p);
	const body = parseBlock(p, 'while');
	if (terminatorAt(p) === 'wend') p.advance();
	else p.error('block-mismatch', 'While without Wend', start.span);
	return { kind: 'While', span: p.spanFrom(start), condition, body };
}

export function parseWith(p: ParserState): WithStatement {
	const start = p.advance();
	const object = parseExpression(p);
	const body = parseBlock(p, 'with');
	if (!eatEnd(p, 'endwith')) p.error('block-mismatch', 'With without End With', start.span);
	return { kind: 'With', span: p.spanFrom(start), object, body };
}
