// Binds statements ([MS-VBAL] 5.4): one small handler per statement kind in a dispatch table.
// Each binds the statement's expressions, marks how variables are written, records With blocks
// and collects the procedure facts (jumps, error handling, End).
import type { Expression, Statement } from '../../lang/index';
import { VARIANT } from '../types';
import { isReference } from './references';
import { checkRaiseEvent } from './raise-event';
import { checkReDim as checkReDimType } from './type-reference-checks';
import {
	checkAssignment,
	checkForEachGroup,
	checkForEachVariable,
	checkForVariable,
	checkWithObject,
} from './checks';
import { checkErase, checkReDim } from './array-checks';
import { propertySite, throughResult } from './assignment-calls';
import { bindInvocation } from './calls';
import type { ExpressionBinder } from './expressions';
import { JUMP_HANDLERS } from './jumps';
import { declareLocal, declareLocalConst } from './locals';
import {
	checkAlignTarget,
	checkCollectionStore,
	checkCounter,
	checkFileStatement,
	checkFunctionTarget,
	checkSetValue,
	checkVariableTarget,
	openLoop,
} from './target-checks';

/** The statement node of a kind (`GoTo` and `GoSub` share one node type). */
export type StatementOf<K, S = Statement> = S extends { readonly kind: infer KK }
	? K extends KK
		? S
		: never
	: never;
export type Handler<K extends Statement['kind']> = (b: StatementBinder, s: StatementOf<K>) => void;
/** A handler for each statement kind in `K`. */
export type Table<K extends Statement['kind'] = Statement['kind']> = {
	readonly [P in K]: Handler<P>;
};

/** Expression-valued fields of the file statements (which raise error 445 when run). */
const FILE_FIELDS = [
	'path',
	'fileNumber',
	'recordLength',
	'recordNumber',
	'target',
	'position',
	'from',
	'to',
	'width',
];

/** Binds a loop body with the loop on the stack Exit For and Exit Do check. */
function loop(b: StatementBinder, kind: 'For' | 'Do', body: readonly Statement[]): void {
	b.expr.ctx.loopStack.push(kind);
	b.block(body);
	b.expr.ctx.loopStack.pop();
}

const HANDLERS: Table = {
	Label: () => undefined,
	AttributeStatement: () => undefined,
	InvalidStatement: () => undefined,
	Assignment: (b, s) => b.assignment(s),
	Call: (b, s) => {
		bindInvocation(b.expr, s, s.callee, s.args, true);
	},
	If: (b, s) => {
		for (const branch of s.branches) {
			b.expr.value(branch.condition);
			b.block(branch.body);
		}
		if (s.elseBody) b.block(s.elseBody);
	},
	SelectCase: (b, s) => {
		b.expr.value(s.subject);
		for (const c of s.cases) {
			for (const t of c.tests) {
				if (t.kind === 'CaseRange') {
					b.expr.value(t.from);
					b.expr.value(t.to);
				} else b.expr.value(t.value);
			}
			b.block(c.body);
		}
		if (s.elseBody) b.block(s.elseBody);
	},
	For: (b, s) => {
		checkForVariable(b.expr.ctx, s.counter, b.expr.target(s.counter, 'Let'));
		checkCounter(b.expr.ctx, s.counter);
		b.expr.markWrite(s.counter, 'for');
		b.expr.value(s.start);
		b.expr.value(s.end);
		if (s.step) b.expr.value(s.step);
		openLoop(b.expr.ctx, 'For', s.counter);
		loop(b, 'For', s.body);
		b.expr.ctx.loopVariables.pop();
	},
	ForEach: (b, s) => {
		const element = b.expr.target(s.element, 'Let');
		b.expr.markWrite(s.element, 'for');
		const collection = b.expr.value(s.collection);
		const member = s.element.kind === 'MemberAccess' && checkVariableTarget(b.expr.ctx, s.element);
		if (!member) checkForEachVariable(b.expr.ctx, s.element, element, collection);
		checkForEachGroup(b.expr.ctx, s.collection, collection);
		openLoop(b.expr.ctx, 'ForEach', s.element);
		loop(b, 'For', s.body);
		b.expr.ctx.loopVariables.pop();
	},
	DoLoop: (b, s) => {
		if (s.condition) b.expr.value(s.condition.expression);
		loop(b, 'Do', s.body);
	},
	While: (b, s) => {
		b.expr.value(s.condition);
		b.block(s.body);
	},
	With: (b, s) => {
		const subjectType = b.expr.objectValue(s.object);
		const ctx = b.expr.ctx;
		checkWithObject(ctx, s.object, subjectType);
		const id = ctx.procedure?.withBlocks.length ?? 0;
		const block = { id, depth: ctx.withStack.length, statement: s, subjectType };
		ctx.procedure?.withBlocks.push(block);
		ctx.withStack.push(block);
		b.block(s.body);
		ctx.withStack.pop();
	},
	...JUMP_HANDLERS,
	ReDim: (b, s) => {
		for (const clause of s.clauses) {
			checkReDimType(b.expr.ctx, clause);
			if (clause.target.kind === 'Name' && !b.expr.ctx.scope.lookup(clause.target.name.name))
				declareLocal(b.expr.ctx, clause.target.name, null, clause.asClause, [], false);
			const type = b.expr.target(clause.target, 'Let');
			b.expr.markWrite(clause.target, 'redim');
			const { ctx } = b.expr;
			const as = clause.asClause;
			if (as) ctx.table.redims.set(clause, ctx.types.named(as.type, ctx.module, as.fixedLength));
			checkReDim(ctx, clause, type);
			for (const bound of clause.bounds) {
				if (bound.lower) b.expr.value(bound.lower);
				b.expr.value(bound.upper);
			}
		}
	},
	Erase: (b, s) => {
		for (const t of s.targets) {
			checkErase(b.expr.ctx, t, b.expr.target(t, 'Let'));
			b.expr.markWrite(t, 'redim');
		}
	},
	RaiseEvent: (b, s) => {
		const ctx = b.expr.ctx;
		const event = ctx.module.events.find((e) => e.name.toLowerCase() === s.name.name.toLowerCase());
		if (!event) ctx.report('event-not-found', s.name.span, s.name.name);
		const f = b.facts();
		if (f) f.raisesEvents = true;
		ctx.dynamic();
		// Event parameters are ByRef unless declared ByVal: a handler may write what is passed.
		for (const a of s.args)
			if (a.value) {
				b.expr.value(a.value);
				if (isReference(b.expr, a.value)) b.expr.markWrite(a.value, 'byref');
			}
		if (event) checkRaiseEvent(b.expr, s, event);
	},
	MidAssignment: (b, s) => {
		b.expr.target(s.target, 'Let');
		checkVariableTarget(b.expr.ctx, s.target);
		b.expr.markWrite(s.target, 'string');
		b.expr.value(s.start);
		if (s.length) b.expr.value(s.length);
		b.expr.value(s.value);
	},
	LSet: (b, s) =>
		checkAlignTarget(b.expr.ctx, 'LSet', s.target, b.stringStatement(s.target, s.value), s.value),
	RSet: (b, s) => {
		checkAlignTarget(b.expr.ctx, 'RSet', s.target, b.stringStatement(s.target, s.value));
	},
	Name: (b, s) => {
		b.expr.value(s.oldPath);
		b.expr.value(s.newPath);
	},
	Error: (b, s) => {
		b.expr.value(s.number);
	},
	Print: (b, s) => {
		if (s.fileNumber) b.expr.value(s.fileNumber);
		for (const item of s.items) if (item.value) b.expr.value(item.value);
	},
	Open: (b, s) => b.fileStatement(s),
	Close: (b, s) => b.fileStatement(s),
	Input: (b, s) => b.fileStatement(s),
	LineInput: (b, s) => b.fileStatement(s),
	Write: (b, s) => b.fileStatement(s),
	Get: (b, s) => b.fileStatement(s),
	Put: (b, s) => b.fileStatement(s),
	Seek: (b, s) => b.fileStatement(s),
	Lock: (b, s) => b.fileStatement(s),
	Unlock: (b, s) => b.fileStatement(s),
	Width: (b, s) => b.fileStatement(s),
	VariableDeclaration: (b, s) => {
		for (const d of s.declarators) {
			for (const bound of d.dimensions?.bounds ?? []) {
				if (bound.lower) b.expr.value(bound.lower);
				b.expr.value(bound.upper);
			}
			if (d.asClause?.fixedLength) b.expr.value(d.asClause.fixedLength);
			declareLocal(
				b.expr.ctx,
				d.name,
				d,
				d.asClause,
				d.dimensions?.bounds ?? null,
				s.keyword === 'Static',
			);
		}
	},
	ConstDeclaration: (b, s) => {
		for (const d of s.declarators) {
			b.expr.value(d.value);
			declareLocalConst(b.expr.ctx, s, d);
		}
	},
};

export class StatementBinder {
	constructor(readonly expr: ExpressionBinder) {}

	block(body: readonly Statement[]): void {
		for (const s of body) this.statement(s);
	}

	statement(s: Statement): void {
		(HANDLERS[s.kind] as Handler<Statement['kind']>)(this, s);
	}

	facts() {
		return this.expr.ctx.procedure?.facts;
	}

	/** `target = value` / `Set target = value`, including Property Let/Set targets. */
	assignment(statement: StatementOf<'Assignment'>): void {
		const { target, value, assignment } = statement;
		const valueType = assignment === 'Set' ? this.expr.objectValue(value) : this.expr.value(value);
		const ctx = this.expr.ctx;
		const args = target.kind === 'CallOrIndex' ? target.args : [];
		const head = target.kind === 'CallOrIndex' ? target.target : target;
		const targetType = this.expr.target(target, statement);
		checkAssignment(ctx, statement, targetType, valueType);
		if (assignment === 'Let') {
			checkFunctionTarget(ctx, target);
			checkCollectionStore(ctx, target);
		} else checkSetValue(ctx, target, targetType, valueType);
		const b = ctx.table.bindings.get(head);
		if (b?.kind === 'procedure' && (head.kind === 'Name' || head.kind === 'MemberAccess')) {
			const site = propertySite(this.expr, b.group, assignment, args, target);
			const through = site ? null : throughResult(this.expr, b.group, assignment, args, target);
			if (site) ctx.invoke(target, { kind: 'call', group: b.group, site });
			else if (through) ctx.invoke(target, through);
			else if (b.group.method?.kind === 'Sub') ctx.report('expected-function', head.span);
			else ctx.report('wrong-number-of-arguments', target.span, b.group.name);
		}
	}

	stringStatement(target: Expression, value: Expression) {
		const type = this.expr.target(target, 'Let');
		this.expr.markWrite(target, 'string');
		this.expr.value(value);
		return type;
	}

	fileStatement(s: Statement): void {
		const record = s as unknown as Record<string, unknown>;
		for (const field of FILE_FIELDS) {
			const v = record[field];
			if (v && typeof v === 'object' && 'kind' in v) this.expr.value(v as Expression);
		}
		for (const field of ['fileNumbers', 'targets']) {
			const list = record[field];
			if (Array.isArray(list)) for (const e of list) this.expr.value(e as Expression);
		}
		const items = record.items;
		if (Array.isArray(items))
			for (const item of items) {
				const v = (item as { value?: Expression | null }).value;
				if (v) this.expr.value(v);
			}
		checkFileStatement(this.expr.ctx, s);
		void VARIANT;
	}
}
