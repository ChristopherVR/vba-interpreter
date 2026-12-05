import type { Argument, CallOrIndex, Expression } from '../ast/expressions';
import type { Statement } from '../ast/statements';
import type { WordToken } from '../tokens';
import { enclosingAccepts, terminatorAt } from './blocks';
import { parseDo, parseFor, parseIf, parseSelect, parseWhile, parseWith } from './control-flow';
import { NestingLimit, type ParserState } from './cursor';
import { parseAttribute, parseConst, parseVariableDeclaration } from './declarations';
import { continuePostfix, parseArgumentList, parseExpression, parsePostfix } from './expressions';
import { parseDebugPrint, parseFileStatement } from './file-statements';
import {
	parseErase,
	parseErrorStatement,
	parseExit,
	parseGoTo,
	parseLSet,
	parseName,
	parseOn,
	parseRaiseEvent,
	parseReDim,
	parseResume,
	parseSetLet,
} from './jumps';

/** `Foo(x)` written as a statement passes `x` by value: the argument becomes a `Paren`. */
function parenthesise(argument: Argument): Argument {
	if (!argument.value || argument.name) return argument;
	return { ...argument, value: { kind: 'Paren', span: argument.span, expression: argument.value } };
}

/** Turns `Mid$(s, 2, 1) = v` into its own statement. */
function midAssignment(
	target: CallOrIndex,
	value: Expression,
	start: WordToken,
	p: ParserState,
): Statement | null {
	const callee = target.target;
	if (callee.kind !== 'Name') return null;
	const name = callee.name.name.toLowerCase();
	if (
		(name !== 'mid' && name !== 'midb') ||
		callee.name.suffix === '%' ||
		target.args.length < 2 ||
		target.args.length > 3
	)
		return null;
	const [first, second, third] = target.args;
	if (!first?.value || !second?.value) return null;
	return {
		kind: 'MidAssignment',
		span: p.spanFrom(start),
		function: name === 'mid' ? 'Mid' : 'MidB',
		target: first.value,
		start: second.value,
		length: third?.value ?? null,
		value,
	};
}

/** An assignment (`x = 1`, `a(1) = 2`) or a call statement without `Call`. */
function parseAssignmentOrCall(p: ParserState): Statement {
	const start = p.token;
	let target = parsePostfix(p, { stopAtSpacedParen: true });
	if (p.isPunct('(') && p.token.spaceBefore) {
		// `a (1) = 2` is still an assignment; otherwise the parentheses open the arguments.
		const saved = p.index;
		const kept = p.diagnostics.items.length;
		const full = continuePostfix(p, target);
		if (p.isPunct('=')) target = full;
		else {
			p.index = saved;
			p.diagnostics.items.length = kept;
		}
	}
	if (p.eatPunct('=')) {
		const value = parseExpression(p);
		if (target.kind === 'CallOrIndex' && start.kind === 'word') {
			const mid = midAssignment(target, value, start, p);
			if (mid) return mid;
		}
		return {
			kind: 'Assignment',
			span: p.spanFrom(start),
			assignment: 'Let',
			explicitLet: false,
			target,
			value,
		};
	}
	if (target.kind === 'InvalidExpression') {
		p.skipToStatementEnd();
		return { kind: 'InvalidStatement', span: p.spanFrom(start) };
	}
	if (p.atStatementEnd()) {
		if (target.kind !== 'CallOrIndex')
			return {
				kind: 'Call',
				span: p.spanFrom(start),
				callee: target,
				args: [],
				explicitCall: false,
			};
		if (target.args.length > 1) p.error('expected', 'Expected: =', target.span);
		const args =
			target.args.length === 1 && target.args[0] ? [parenthesise(target.args[0])] : target.args;
		return {
			kind: 'Call',
			span: p.spanFrom(start),
			callee: target.target,
			args,
			explicitCall: false,
		};
	}
	let callee: Expression = target;
	const leading: Argument[] = [];
	if (
		target.kind === 'CallOrIndex' &&
		target.args.length === 1 &&
		target.args[0] &&
		p.isPunct(',')
	) {
		// `Foo(1), 2` reads as `Foo (1), 2`.
		callee = target.target;
		leading.push(parenthesise(target.args[0]));
		p.advance();
	}
	const args = [...leading, ...parseArgumentList(p, false)];
	return { kind: 'Call', span: p.spanFrom(start), callee, args, explicitCall: false };
}

function parseCall(p: ParserState): Statement {
	const start = p.advance();
	const expression = parsePostfix(p);
	if (expression.kind === 'CallOrIndex')
		return {
			kind: 'Call',
			span: p.spanFrom(start),
			callee: expression.target,
			args: expression.args,
			explicitCall: true,
		};
	return {
		kind: 'Call',
		span: p.spanFrom(start),
		callee: expression,
		args: [],
		explicitCall: true,
	};
}

const SCOPE_WORDS = new Set(['public', 'private', 'global', 'friend']);

/** Dispatches on the first word of a statement inside a procedure. */
function parseStatementInner(p: ParserState): Statement {
	const token = p.token;
	if (token.kind !== 'word' || token.bracketed || token.suffix !== null)
		return parseAssignmentOrCall(p);
	const next = p.peek(1);
	const assigned =
		next.kind === 'punct' &&
		(next.value === '=' || next.value === '.' || next.value === '(' || next.value === '!');
	switch (token.lower) {
		case 'dim':
			p.advance();
			return parseVariableDeclaration(p, token, 'Dim');
		case 'static':
			p.advance();
			return parseVariableDeclaration(p, token, 'Static');
		case 'const':
			return parseConst(p, token, null);
		case 'if':
			return parseIf(p);
		case 'select':
			return parseSelect(p);
		case 'for':
			return parseFor(p);
		case 'do':
			return parseDo(p);
		case 'while':
			return parseWhile(p);
		case 'with':
			return parseWith(p);
		case 'exit':
			return parseExit(p);
		case 'goto':
			return parseGoTo(p, 'GoTo');
		case 'gosub':
			return parseGoTo(p, 'GoSub');
		case 'return':
		case 'stop':
		case 'end':
			p.advance();
			return {
				kind: token.lower === 'return' ? 'Return' : token.lower === 'stop' ? 'Stop' : 'End',
				span: token.span,
			};
		case 'on':
			return parseOn(p);
		case 'resume':
			return parseResume(p);
		case 'redim':
			return parseReDim(p);
		case 'erase':
			return parseErase(p);
		case 'raiseevent':
			return parseRaiseEvent(p);
		case 'lset':
			return parseLSet(p, 'LSet');
		case 'rset':
			return parseLSet(p, 'RSet');
		case 'set':
			return parseSetLet(p, 'Set');
		case 'let':
			return parseSetLet(p, 'Let');
		case 'call':
			return parseCall(p);
		case 'attribute':
			return parseAttribute(p);
		case 'debug':
			if (p.isPunct('.', 1) && p.isWord('print', 2)) return parseDebugPrint(p);
			break;
		case 'error':
			if (!assigned) return parseErrorStatement(p);
			break;
		case 'name':
			if (!assigned) return parseName(p);
			break;
		case 'line':
			if (p.isWord('input', 1)) return parseFileStatement(p, 'line') as Statement;
			break;
		case 'width':
			if (p.isPunct('#', 1)) return parseFileStatement(p, 'width') as Statement;
			break;
		case 'open':
		case 'close':
		case 'print':
		case 'write':
		case 'input':
		case 'get':
		case 'put':
		case 'seek':
		case 'lock':
		case 'unlock':
			if (!assigned || token.lower === 'print' || token.lower === 'input')
				return parseFileStatement(p, token.lower) as Statement;
			break;
	}
	if (SCOPE_WORDS.has(token.lower)) {
		p.error('invalid-inside-procedure', 'Invalid inside procedure', token.span);
		p.skipToStatementEnd();
		return { kind: 'InvalidStatement', span: p.spanFrom(token) };
	}
	return parseAssignmentOrCall(p);
}

/**
 * Parses one statement and checks that its end follows. Errors are reported and skipped to the
 * end of the statement, so a bad line never stops the parse.
 */
export function parseStatement(p: ParserState): Statement | null {
	const start = p.token;
	let statement: Statement;
	try {
		statement = parseStatementInner(p);
	} catch (error) {
		if (!(error instanceof NestingLimit)) throw error;
		p.error('too-complex', 'Expression too complex', start.span);
		p.skipToStatementEnd();
		return { kind: 'InvalidStatement', span: p.spanFrom(start) };
	}
	const terminator = terminatorAt(p);
	if (!p.atStatementEnd() && !(terminator && enclosingAccepts(p, terminator))) {
		const extra = p.token;
		p.expected('end of statement');
		p.skipToStatementEnd();
		if (extra === start) return { kind: 'InvalidStatement', span: p.spanFrom(start) };
	}
	return statement;
}
