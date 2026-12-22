import type { Argument, CallOrIndex, Expression } from '../ast/expressions';
import type { Statement } from '../ast/statements';
import type { Token, WordToken } from '../tokens';
import { NestingLimit } from './cursor';
import { ParserPart } from './part';

/** `Foo(x)` written as a statement passes `x` by value: the argument becomes a `Paren`. */
function parenthesise(argument: Argument): Argument {
	if (!argument.value || argument.name) return argument;
	return { ...argument, value: { kind: 'Paren', span: argument.span, expression: argument.value } };
}

const SCOPE_WORDS = new Set(['public', 'private', 'global', 'friend']);
const FILE_KEYWORDS = new Set([
	'open',
	'close',
	'print',
	'write',
	'input',
	'get',
	'put',
	'seek',
	'lock',
	'unlock',
]);

/** Statements inside a procedure ([MS-VBAL] 5.4): dispatch on the first word, calls and assignments. */
export class StatementParser extends ParserPart {
	/**
	 * Parses one statement and checks that its end follows. Errors are reported and skipped to the
	 * end of the statement, so a bad line never stops the parse.
	 */
	parse(): Statement | null {
		const p = this.p;
		const start = p.token;
		let statement: Statement;
		try {
			statement = this.#dispatch();
		} catch (error) {
			if (!(error instanceof NestingLimit)) throw error;
			p.error('too-complex', 'Expression too complex', start.span);
			p.skipStatement();
			return { kind: 'InvalidStatement', span: p.spanFrom(start) };
		}
		if (!p.atStatementEnd() && !p.afterSeparator()) {
			const extra = p.token;
			p.expected('end of statement');
			p.skipStatement();
			if (extra === start) return { kind: 'InvalidStatement', span: p.spanFrom(start) };
		}
		p.statementOnLine = !p.afterSeparator();
		return statement;
	}

	/** Dispatches on the first word of a statement. */
	#dispatch(): Statement {
		const p = this.p;
		const token = p.token;
		if (token.kind !== 'word' || token.bracketed || token.suffix !== null)
			return this.#assignmentOrCall();
		const { conditionals, loops, jumps, files, declarations } = this.parser;
		const next = p.peek(1);
		const assigned =
			next.kind === 'punct' &&
			(next.value === '=' || next.value === '.' || next.value === '(' || next.value === '!');
		switch (token.lower) {
			case 'dim':
			case 'static':
				p.advance();
				return declarations.variables(token, token.lower === 'dim' ? 'Dim' : 'Static');
			case 'const':
				return declarations.constants(token, null);
			case 'if':
				return conditionals.parseIf();
			case 'select':
				return conditionals.parseSelect();
			case 'for':
				return loops.parseFor();
			case 'do':
				return loops.parseDo();
			case 'while':
				return loops.parseWhile();
			case 'with':
				return loops.parseWith();
			case 'return':
			case 'stop':
			case 'end':
				p.advance();
				return {
					kind: token.lower === 'return' ? 'Return' : token.lower === 'stop' ? 'Stop' : 'End',
					span: token.span,
				};
			case 'call':
				return this.#call();
			case 'attribute':
				return declarations.attribute();
			case 'debug':
				if (p.isPunct('.', 1) && p.isWord('print', 2)) return files.debugPrint();
				break;
			case 'line':
				if (p.isWord('input', 1)) return files.parse('line');
				break;
			case 'width':
				if (p.isPunct('#', 1)) return files.parse('width');
				break;
			case 'error':
			case 'name':
				if (!assigned) return jumps.parse(token.lower) as Statement;
				break;
			default: {
				if (FILE_KEYWORDS.has(token.lower)) {
					if (!assigned || token.lower === 'print' || token.lower === 'input')
						return files.parse(token.lower);
					break;
				}
				const statement = jumps.parse(token.lower);
				if (statement) return statement;
			}
		}
		if (SCOPE_WORDS.has(token.lower))
			return this.parser.blocks.skipInvalid('Invalid inside procedure', 'invalid-inside-procedure');
		return this.#assignmentOrCall();
	}

	/** An assignment (`x = 1`, `a(1) = 2`) or a call statement without `Call`. */
	#assignmentOrCall(): Statement {
		const p = this.p;
		const expressions = this.parser.expressions;
		const start = p.token;
		let target = expressions.postfix({ stopAtSpacedParen: true });
		if (p.isPunct('(') && p.token.spaceBefore) {
			// `a (1) = 2` is still an assignment; otherwise the parentheses open the arguments.
			const mark = p.mark();
			const full = expressions.continuePostfix(target);
			if (p.isPunct('=')) target = full;
			else p.reset(mark);
		}
		if (p.eatPunct('=')) {
			const value = expressions.parse();
			const mid = target.kind === 'CallOrIndex' ? this.#midAssignment(target, value, start) : null;
			if (mid) return mid;
			const span = p.spanFrom(start);
			return { kind: 'Assignment', span, assignment: 'Let', explicitLet: false, target, value };
		}
		if (target.kind === 'InvalidExpression') {
			p.skipStatement();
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
			const only = target.args.length === 1 ? target.args[0] : undefined;
			const args = only ? [parenthesise(only)] : target.args;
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
		const only =
			target.kind === 'CallOrIndex' && target.args.length === 1 ? target.args[0] : undefined;
		if (target.kind === 'CallOrIndex' && only && p.isPunct(',')) {
			// `Foo(1), 2` reads as `Foo (1), 2`.
			callee = target.target;
			leading.push(parenthesise(only));
			p.advance();
		}
		const args = [...leading, ...this.parser.arguments.list(false)];
		return { kind: 'Call', span: p.spanFrom(start), callee, args, explicitCall: false };
	}

	/** Turns `Mid$(s, 2, 1) = v` into its own statement. */
	#midAssignment(target: CallOrIndex, value: Expression, start: Token): Statement | null {
		const callee = target.target;
		if (callee.kind !== 'Name' || start.kind !== 'word') return null;
		const name = callee.name.name.toLowerCase();
		const [first, second, third] = target.args;
		if (
			(name !== 'mid' && name !== 'midb') ||
			callee.name.suffix === '%' ||
			target.args.length > 3 ||
			!first?.value ||
			!second?.value
		)
			return null;
		return {
			kind: 'MidAssignment',
			span: this.p.spanFrom(start),
			function: name === 'mid' ? 'Mid' : 'MidB',
			target: first.value,
			start: second.value,
			length: third?.value ?? null,
			value,
		};
	}

	#call(): Statement {
		const p = this.p;
		const start = p.advance() as WordToken;
		const expression = this.parser.expressions.postfix();
		const call = expression.kind === 'CallOrIndex';
		return {
			kind: 'Call',
			span: p.spanFrom(start),
			callee: call ? expression.target : expression,
			args: call ? expression.args : [],
			explicitCall: true,
		};
	}
}
