import type { Expression } from '../ast/expressions';
import type {
	CaseClause,
	CaseTest,
	IfBranch,
	IfStatement,
	SelectCaseStatement,
	Statement,
} from '../ast/statements';
import type { Token } from '../tokens';
import { spacedComparisonAt } from './operators';
import { ParserPart } from './part';
import { enclosingAccepts, strayMessage, terminatorAt } from './terminators';

const COMPARISONS = new Set(['=', '<>', '<', '>', '<=', '>=']);
type Comparison = '=' | '<>' | '<' | '>' | '<=' | '>=';

/** `If` (block and single-line) and `Select Case` ([MS-VBAL] 5.4.2.8 to 5.4.2.10). */
export class ConditionalParser extends ParserPart {
	parseIf(): IfStatement {
		return this.p.nested(() => this.#if());
	}

	#if(): IfStatement {
		const p = this.p;
		const start = p.advance();
		const condition = this.parser.expressions.parse();
		p.expectWord('then', 'Then');
		if (!p.atLineEnd()) return this.#singleLineIf(start, condition);
		return this.#withSingleLineIfReset(() => {
			const blocks = this.parser.blocks;
			const body = blocks.parse('if');
			const branches: IfBranch[] = [{ kind: 'IfBranch', span: p.spanFrom(start), condition, body }];
			let elseBody: Statement[] | null = null;
			for (const loop = p.loop(); loop.continues();) {
				const terminator = terminatorAt(p);
				if (terminator === 'elseif' || terminator === 'else' || terminator === 'endif')
					p.checkFirstOnLine();
				if (terminator === 'elseif' && elseBody === null) {
					const branchStart = p.advance();
					const branchCondition = this.parser.expressions.parse();
					p.expectWord('then', 'Then');
					const body = blocks.parse('if');
					const span = p.spanFrom(branchStart);
					branches.push({ kind: 'IfBranch', span, condition: branchCondition, body });
				} else if (terminator === 'else' && elseBody === null) {
					p.advance();
					elseBody = blocks.parse('if');
				} else if (blocks.eatEnd('endif')) {
					break;
				} else if (terminator === 'elseif' || terminator === 'else') {
					// The block goes on: its `End If` still closes it.
					blocks.skipInvalid('Else without If', 'block-mismatch');
					for (const statement of blocks.parse('if')) elseBody?.push(statement);
				} else {
					p.error('block-mismatch', 'Block If without End If', start.span);
					break;
				}
			}
			return { kind: 'If', span: p.spanFrom(start), form: 'block', branches, elseBody };
		});
	}

	#singleLineIf(start: Token, condition: Expression): IfStatement {
		const p = this.p;
		p.singleLineIf++;
		try {
			const body = this.#lineStatements();
			const branch: IfBranch = { kind: 'IfBranch', span: p.spanFrom(start), condition, body };
			const elseBody = p.eatWord('else') ? this.#lineStatements() : null;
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

	/** Statements on one line, separated by `:`, up to the line end or the `Else` of a single-line If. */
	#lineStatements(): Statement[] {
		const p = this.p;
		const body: Statement[] = [];
		const first = p.token;
		if (first.kind === 'number' && first.integral) {
			// `If x Then 100` jumps to line 100.
			const label = this.parser.blocks.labelRef();
			body.push({ kind: 'GoTo', span: label.span, label });
		}
		for (const loop = p.loop(); loop.continues();) {
			while (p.eatPunct(':'));
			if (p.atLineEnd() || p.isWord('else')) break;
			// No block ends inside a single-line If: `If x Then Next` is a stray terminator.
			const terminator = terminatorAt(p);
			if (terminator) {
				body.push(this.parser.blocks.skipInvalid(strayMessage(terminator, p), 'block-mismatch'));
				continue;
			}
			const statement = this.parser.statements.parse();
			if (statement) body.push(statement);
		}
		return body;
	}

	/** Runs `parse` outside any single-line If: a block statement starts a new statement list. */
	#withSingleLineIfReset<T>(parse: () => T): T {
		const p = this.p;
		const saved = p.singleLineIf;
		p.singleLineIf = 0;
		try {
			return parse();
		} finally {
			p.singleLineIf = saved;
		}
	}

	parseSelect(): SelectCaseStatement {
		const p = this.p;
		const blocks = this.parser.blocks;
		const start = p.advance();
		p.expectWord('case', 'Case');
		const subject = this.parser.expressions.parse();
		const cases: CaseClause[] = [];
		let elseBody: Statement[] | null = null;
		return this.#withSingleLineIfReset(() => {
			if (!p.atStatementEnd()) {
				p.expected('end of statement');
				p.skipToStatementEnd();
			}
			for (const loop = p.loop(); loop.continues();) {
				p.skipSeparators();
				const terminator = terminatorAt(p);
				if (terminator === 'case') {
					const caseStart = p.advance();
					if (p.eatWord('else')) {
						if (elseBody !== null)
							p.error('block-mismatch', 'Case Else already given', caseStart.span);
						elseBody = blocks.parse('select');
						continue;
					}
					const tests = this.#caseTests();
					if (elseBody !== null) p.error('block-mismatch', 'Case after Case Else', caseStart.span);
					const body = blocks.parse('select');
					cases.push({ kind: 'CaseClause', span: p.spanFrom(caseStart), tests, body });
				} else if (blocks.eatEnd('endselect')) {
					break;
				} else if (p.token.kind === 'eof' || (terminator && enclosingAccepts(p, terminator))) {
					p.error('block-mismatch', 'Select Case without End Select', start.span);
					break;
				} else blocks.skipInvalid('Expected: Case', 'expected');
			}
			return { kind: 'SelectCase', span: p.spanFrom(start), subject, cases, elseBody };
		});
	}

	#caseTests(): CaseTest[] {
		const p = this.p;
		const expressions = this.parser.expressions;
		const tests: CaseTest[] = [];
		do {
			const start = p.token;
			const hadIs = p.eatWord('is') !== null;
			const token = p.token;
			const spaced = spacedComparisonAt(p);
			if (token.kind === 'punct' && COMPARISONS.has(token.value)) {
				p.advance();
				if (spaced) p.advance();
				const value = expressions.parse();
				const operator = (spaced ?? token.value) as Comparison;
				tests.push({ kind: 'CaseIs', span: p.spanFrom(start), operator, value });
				continue;
			}
			if (hadIs) p.expected('comparison operator');
			const value = expressions.parse();
			if (p.eatWord('to')) {
				const to = expressions.parse();
				tests.push({ kind: 'CaseRange', span: p.spanFrom(start), from: value, to });
			} else tests.push({ kind: 'CaseValue', span: p.spanFrom(start), value });
		} while (p.eatPunct(','));
		return tests;
	}
}
