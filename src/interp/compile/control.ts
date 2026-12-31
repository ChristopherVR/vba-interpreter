// Structured statements ([MS-VBAL] 5.4.2): If, Select Case, For, For Each, Do, While and With,
// laid out as conditional jumps around their bodies.
import type {
	CaseTest,
	ForEachStatement,
	ForStatement,
	IfStatement,
	SelectCaseStatement,
	Expression,
} from '../../lang/index';
import {
	ForEachCursor,
	eq,
	ge,
	gt,
	le,
	lt,
	ne,
	type CompareMode,
	type Ref,
	type Value,
} from '../../runtime/index';
import type { MaybePromise } from '../async';
import { closeCursor, type Frame } from '../frame';
import { release, retain } from '../objects/lifetime';
import { scalarAlone } from './ahead';
import { CodeBuilder, Target } from './builder';
import { forEachInit, forEachNext } from './for-each';
import { forInit, forNext } from './for-loop';
import type { StatementHandlers, StatementCompilerLike } from './statement-types';
import type { Instr } from './types';
import { condition, isTrue } from './truth';

/** Emits `if not cond goto target`. */
function jumpUnless(
	b: CodeBuilder,
	cond: (f: Frame) => MaybePromise<boolean>,
	target: Target,
): void {
	b.emit((f) => {
		const r = cond(f);
		return r instanceof Promise
			? r.then((ok) => (ok ? undefined : target.pc))
			: r
				? undefined
				: target.pc;
	});
}

function jumpIf(b: CodeBuilder, cond: (f: Frame) => MaybePromise<boolean>, target: Target): void {
	b.emit((f) => {
		const r = cond(f);
		return r instanceof Promise
			? r.then((ok) => (ok ? target.pc : undefined))
			: r
				? target.pc
				: undefined;
	});
}

type Compare = typeof eq;
const COMPARE: Record<string, Compare> = {
	'=': eq,
	'<>': ne,
	'<': lt,
	'>': gt,
	'<=': le,
	'>=': ge,
};

export const CONTROL: Pick<
	StatementHandlers,
	'If' | 'SelectCase' | 'For' | 'ForEach' | 'DoLoop' | 'While' | 'With'
> = {
	If: (c, s: IfStatement) => {
		const end = new Target();
		for (const branch of s.branches) {
			const next = new Target();
			c.at(branch);
			jumpUnless(c.b, condition(scalarAlone(c.x, branch.condition)), next);
			c.block(branch.body);
			c.b.jump(end);
			c.b.mark(next);
		}
		if (s.elseBody) c.block(s.elseBody);
		c.b.mark(end);
	},
	SelectCase: (c, s: SelectCaseStatement) => {
		const id = c.b.block();
		const subject = scalarAlone(c.x, s.subject);
		const evaluate = c.b.effect((f) => {
			const v = subject(f);
			if (v instanceof Promise)
				return v.then((y) => {
					f.loops[id] = y;
					return y;
				});
			f.loops[id] = v;
			return v;
		});
		const end = new Target();
		for (const clause of s.cases) {
			const next = new Target();
			c.at(clause);
			const tests = clause.tests.map((t) => caseTest(c, t, id, s.subject));
			jumpUnless(c.b, anyOf(tests), next);
			c.block(clause.body);
			c.b.jump(end);
			c.b.mark(next);
		}
		if (s.elseBody) c.block(s.elseBody);
		c.b.mark(end);
		// Resume Next after an error in the subject skips the whole Select Case, as Excel does.
		(c.b.code[evaluate] as Instr).skip = end;
	},
	For: (c, s: ForStatement) => {
		const exit = new Target();
		const body = new Target();
		const id = c.b.block();
		forInit(c, s, id, exit);
		c.b.mark(body);
		c.b.loops.push({ kind: 'For', exit });
		c.turn(s, exit);
		c.b.loops.pop();
		const end = c.b.pc;
		c.at(s);
		c.b.sequence = undefined; // Next is lowered to a synthetic jump at the For location.
		forNext(c, s, id, body);
		c.leaves(end);
		c.b.mark(exit);
	},
	ForEach: (c, s: ForEachStatement) => {
		const exit = new Target();
		const past = new Target();
		const fetch = new Target();
		const id = c.b.block();
		forEachInit(c, s, id, { from: fetch, to: exit });
		c.b.mark(fetch);
		forEachNext(c, s, id, exit);
		const body = new Target();
		c.b.mark(body);
		c.b.loops.push({ kind: 'For', exit, cursor: id });
		c.turn(s, past);
		c.b.loops.pop();
		const end = c.b.pc;
		forEachNext(c, s, id, exit, body);
		c.leaves(end);
		c.b.mark(exit);
		c.b.emit((f) => {
			const cursor = f.loops[id];
			if (!(cursor instanceof ForEachCursor && cursor.abandoned)) closeCursor(f, id);
			return undefined;
		});
		// (An error that leaves the loop keeps its array locked.)
		c.b.mark(past);
	},
	DoLoop: (c, s) => {
		const top = new Target();
		const exit = new Target();
		const cond = s.condition;
		const alone = cond?.position === 'pre';
		const test = cond
			? condition(alone ? scalarAlone(c.x, cond.expression) : c.x.scalar(cond.expression))
			: null;
		c.b.mark(top);
		if (cond && test && cond.position === 'pre') {
			c.at(cond);
			if (cond.mode === 'While') jumpUnless(c.b, test, exit);
			else jumpIf(c.b, test, exit);
		}
		c.b.loops.push({ kind: 'Do', exit });
		c.turn(s, exit);
		c.b.loops.pop();
		const end = c.b.pc;
		if (cond && test && cond.position === 'post') {
			c.at(cond);
			if (cond.mode === 'While') jumpIf(c.b, test, top);
			else jumpUnless(c.b, test, top);
		} else c.b.jump(top);
		c.leaves(end);
		c.b.mark(exit);
	},
	While: (c, s) => {
		const top = new Target();
		const exit = new Target();
		c.b.mark(top);
		jumpUnless(c.b, condition(scalarAlone(c.x, s.condition)), exit);
		c.turn(s, exit);
		c.b.jump(top);
		c.b.mark(exit);
	},
	With: (c, s) => {
		const block = c.x.ctx.procedure?.withBlocks.find((w) => w.statement === s);
		const id = block?.id ?? -1;
		// A subject that failed leaves the block without one, whatever it had when it last ran.
		const enter = <T>(
			subject: (f: Frame) => MaybePromise<T>,
			keep: (f: Frame, found: T) => void,
		): void => {
			const failed = (f: Frame, e: unknown): never => {
				leave(f, id);
				throw e;
			};
			c.b.emit((f) => {
				let found: MaybePromise<T>;
				try {
					found = subject(f);
				} catch (e) {
					return failed(f, e);
				}
				if (found instanceof Promise)
					return found.then(
						(v) => void keep(f, v),
						(e: unknown) => failed(f, e),
					);
				keep(f, found);
				return undefined;
			});
		};
		if (block?.subjectType.kind === 'udt') {
			// A With over a UDT binds its storage: assigning the whole variable inside the block
			// does not detach `.field` from it.
			const storage = c.x.ref(s.object);
			// The record lives as long as the block, whatever becomes of where it was found.
			const { holds } = c.x.ctx.services.udtType(block.subjectType.udt);
			enter<Ref>(storage, (f, ref) => {
				(f.withRefs ??= [])[id] = ref;
				if (holds) hold(f, id, ref.get());
			});
			c.block(s.body);
			c.b.emit((f) => leave(f, id));
			return;
		}
		// Entering the block again (GoTo) replaces the subject; leaving it by Exit For, Exit Do or GoTo
		// keeps it until then or until the procedure ends, as in Office.
		enter<Value>(c.x.value(s.object), (f, v) => hold(f, id, v));
		c.block(s.body);
		c.b.emit((f) => leave(f, id));
	},
};

/** The subject of With block `id` is now `v`. */
function hold(f: Frame, id: number, v: Value): void {
	const subjects = (f.with ??= []);
	const old = subjects[id];
	retain(v);
	subjects[id] = v;
	if (old) release(old);
}

/** With block `id` has no subject: it ended, or its subject could not be evaluated. */
function leave(f: Frame, id: number): undefined {
	const old = f.with?.[id];
	if (f.with) f.with[id] = undefined;
	if (f.withRefs) f.withRefs[id] = undefined;
	if (old) release(old);
	return undefined;
}

function anyOf(
	tests: ((f: Frame) => MaybePromise<boolean>)[],
): (f: Frame) => MaybePromise<boolean> {
	return (f) => {
		for (let i = 0; i < tests.length; i++) {
			const r = (tests[i] as (f: Frame) => MaybePromise<boolean>)(f);
			if (r instanceof Promise) return r.then((ok) => (ok ? true : anyOf(tests.slice(i + 1))(f)));
			if (r) return true;
		}
		return false;
	};
}

function caseTest(
	c: StatementCompilerLike,
	t: CaseTest,
	id: number,
	subject: Expression,
): (f: Frame) => MaybePromise<boolean> {
	const compare: CompareMode = c.x.ctx.compareText ? 1 : 0;
	const test = (e: Expression, op: Compare) => {
		const v = c.x.scalar(e);
		const typed = c.x.ctx.program.comparisonTyping(subject, e);
		return (f: Frame): MaybePromise<boolean> => {
			const r = v(f);
			const check = (y: Value) =>
				isTrue(op(f.loops[id] as Value, y, compare, typed, f.session), f.session);
			return r instanceof Promise ? r.then(check) : check(r);
		};
	};
	switch (t.kind) {
		case 'CaseValue':
			return test(t.value, eq);
		case 'CaseIs':
			return test(t.value, COMPARE[t.operator] as Compare);
		case 'CaseRange': {
			const from = test(t.from, ge);
			const to = test(t.to, le);
			return (f) => {
				// MS-VBAL 5.4.2.10 combines the range comparisons with eager And.
				const finish = (lower: boolean): MaybePromise<boolean> => {
					const upper = to(f);
					return upper instanceof Promise ? upper.then((ok) => lower && ok) : lower && upper;
				};
				const lower = from(f);
				return lower instanceof Promise ? lower.then(finish) : finish(lower);
			};
		}
	}
}
