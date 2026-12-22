import type { Expression } from '../ast/expressions';
import type {
	ExitStatement,
	GoToStatement,
	LabelRef,
	OnErrorStatement,
	OnGoToStatement,
	ReDimClause,
	ReDimStatement,
	ResumeStatement,
	Statement,
} from '../ast/statements';
import { ParserPart } from './part';

const EXIT_TARGETS = {
	do: 'Do',
	for: 'For',
	function: 'Function',
	property: 'Property',
	sub: 'Sub',
} as const;

/**
 * Jumps (`Exit`, `GoTo`, `GoSub`, `On ... GoTo`, `On Error`, `Resume`) and the simple keyword
 * statements (`ReDim`, `Erase`, `RaiseEvent`, `LSet`, `RSet`, `Set`, `Let`, `Name`, `Error`).
 */
export class JumpParser extends ParserPart {
	/** Parses the statement `lower` starts, or returns null when it starts none of these. */
	parse(lower: string): Statement | null {
		switch (lower) {
			case 'exit':
				return this.#exit();
			case 'goto':
				return this.#goTo('GoTo');
			case 'gosub':
				return this.#goTo('GoSub');
			case 'on':
				return this.#on();
			case 'resume':
				return this.#resume();
			case 'redim':
				return this.#reDim();
			case 'erase':
				return this.#keywordAnd((start) => ({
					kind: 'Erase',
					span: start.span,
					targets: this.#list(() => this.parser.expressions.postfix()),
				}));
			case 'raiseevent':
				return this.#keywordAnd((start) => {
					const name = this.parser.declarations.nameRef();
					const parenthesised = this.p.eatPunct('(');
					const args = parenthesised ? this.parser.arguments.list(true) : [];
					const named = args.find((a) => a.name)?.name;
					if (named && !this.p.basic) this.p.error('unexpected', 'Syntax error', named.span);
					return {
						kind: 'RaiseEvent',
						span: start.span,
						name,
						args,
						...(parenthesised && args.length === 0 ? { emptyParentheses: true } : {}),
					};
				});
			case 'lset':
			case 'rset':
				return this.#keywordAnd((start) => {
					const { target, value } = this.#targetEqualsValue();
					return { kind: lower === 'lset' ? 'LSet' : 'RSet', span: start.span, target, value };
				});
			case 'set':
			case 'let':
				return this.#keywordAnd((start) => ({
					kind: 'Assignment',
					span: start.span,
					assignment: lower === 'set' ? 'Set' : 'Let',
					explicitLet: lower === 'let',
					...this.#targetEqualsValue(),
				}));
			case 'name':
				return this.#keywordAnd((start) => {
					const oldPath = this.parser.expressions.parse();
					this.p.expectWord('as', 'As');
					const newPath = this.parser.expressions.parse();
					return { kind: 'Name', span: start.span, oldPath, newPath };
				});
			case 'error':
				return this.#keywordAnd((start) => ({
					kind: 'Error',
					span: start.span,
					number: this.parser.expressions.parse(),
				}));
		}
		return null;
	}

	/** Consumes the keyword, builds the statement, and gives it the span up to its last token. */
	#keywordAnd(build: (start: { span: Statement['span'] }) => Statement): Statement {
		const p = this.p;
		const start = p.advance();
		const statement = build(start);
		return { ...statement, span: p.spanFrom(start) };
	}

	#list<T>(item: () => T): T[] {
		const items: T[] = [];
		do items.push(item());
		while (this.p.eatPunct(','));
		return items;
	}

	#targetEqualsValue(): { target: Expression; value: Expression } {
		const target = this.parser.expressions.postfix();
		this.p.expectPunct('=');
		return { target, value: this.parser.expressions.parse() };
	}

	#exit(): ExitStatement {
		const p = this.p;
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

	#goTo(kind: 'GoTo' | 'GoSub'): GoToStatement {
		const p = this.p;
		const start = p.advance();
		const label = this.parser.blocks.labelRef();
		return { kind, span: p.spanFrom(start), label };
	}

	#on(): OnErrorStatement | OnGoToStatement {
		const p = this.p;
		const start = p.advance();
		const local = p.eatWord('local') !== null;
		if (local || p.isWord('error')) {
			p.expectWord('error', 'Error');
			const onError = (action: OnErrorStatement['action'], label: LabelRef | null = null) =>
				({ kind: 'OnError', span: p.spanFrom(start), local, action, label }) as const;
			if (p.eatWord('resume')) {
				p.expectWord('next', 'Next');
				return onError('resumeNext');
			}
			p.expectWord('goto', 'GoTo');
			const token = p.token;
			if (token.kind === 'number' && token.value === 0 && token.integral) {
				p.advance();
				return onError('disable');
			}
			if (p.eatPunct('-')) {
				const one = p.token;
				if (one.kind === 'number' && one.value === 1) p.advance();
				else p.expected('1');
				return onError('clear');
			}
			const label = this.parser.blocks.labelRef();
			return onError('goto', label);
		}
		const selector = this.parser.expressions.parse();
		const gosub = p.isWord('gosub');
		if (!p.eatWord('goto') && !p.eatWord('gosub')) p.expected('GoTo or GoSub');
		const labels = this.#list(() => this.parser.blocks.labelRef());
		return { kind: 'OnGoTo', span: p.spanFrom(start), selector, gosub, labels };
	}

	#resume(): ResumeStatement {
		const p = this.p;
		const start = p.advance();
		const resume = (action: ResumeStatement['action'], label: LabelRef | null = null) =>
			({ kind: 'Resume', span: p.spanFrom(start), action, label }) as const;
		if (p.atStatementEnd()) return resume('retry');
		if (p.eatWord('next')) return resume('next');
		const token = p.token;
		if (token.kind === 'number' && token.value === 0 && token.integral) {
			p.advance();
			return resume('retry');
		}
		const label = this.parser.blocks.labelRef();
		return resume('label', label);
	}

	/**
	 * The array a `ReDim` names, before its bounds: a variable or a member access expression
	 * ([MS-VBAL] 5.4.3.3), whose object may be indexed (`ReDim a(0).Items(2)`).
	 */
	#reDimTarget(): Expression {
		const p = this.p;
		const expressions = this.parser.expressions;
		const token = p.token;
		let target: Expression;
		if (p.eatPunct('.')) {
			const member = expressions.memberName();
			target = { kind: 'MemberAccess', span: p.spanFrom(token), object: null, member };
		} else {
			const name = this.parser.declarations.nameRef();
			target = { kind: 'Name', span: name.span, name };
		}
		const outer = p.depth;
		try {
			while (p.isPunct('.') || this.#indexesObject()) {
				p.enter();
				target = expressions.link(target);
			}
		} finally {
			p.depth = outer;
		}
		return target;
	}

	/** Whether the parentheses here are subscripts of an object, as a `.` follows, and no bounds. */
	#indexesObject(): boolean {
		const p = this.p;
		let depth = 0;
		for (let i = 0; ; i++) {
			const token = p.peek(i);
			const mark = token.kind === 'punct' ? token.value : token.kind;
			if (mark === '(') depth++;
			else if (depth === 0) return i > 0 && mark === '.' && !token.spaceBefore;
			else if (mark === ')') depth--;
			else if (mark === 'newline' || mark === 'eof' || mark === ':') return false;
		}
	}

	#reDim(): ReDimStatement {
		const p = this.p;
		const declarations = this.parser.declarations;
		const start = p.advance();
		const preserve = p.eatWord('preserve') !== null;
		const clauses = this.#list((): ReDimClause => {
			const begin = p.token;
			const target = this.#reDimTarget();
			const opened = p.token;
			const bounds = p.expectPunct('(') ? declarations.bounds() : [];
			// `ReDim a()` names no size: the subscripts are required.
			if (bounds.length === 0 && opened.kind === 'punct' && !this.parser.basic)
				p.error('unexpected', 'Syntax error', p.spanFrom(opened));
			const asClause = declarations.asClause();
			return { kind: 'ReDimClause', span: p.spanFrom(begin), target, bounds, asClause };
		});
		return { kind: 'ReDim', span: p.spanFrom(start), preserve, clauses };
	}
}
