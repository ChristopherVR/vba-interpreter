// `For counter = start To end [Step step]` ([MS-VBAL] 5.4.2.3). Start, end and step are evaluated
// once; the counter is stored through its declared type each round. Integer and Long counters with
// integral steps take a fast path that falls back to the runtime's operators on overflow.
//
// What Excel does with the three values (conformance case for_bounds): a declared counter converts
// each to its own type as it is evaluated, and is itself stored last. A Variant counter evaluates
// all three, then converts them to the one type that holds them all.
import type { ForStatement } from '../../lang/index';
import {
	EMPTY,
	VT,
	VbaRuntimeError,
	add,
	cmp,
	isDate,
	letAs,
	toBool,
	toDbl,
	vInt,
	vLng,
	type VLng,
	type Value,
	type VbaSession,
} from '../../runtime/index';
import { isVariant } from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import type { ScalarCell } from '../storage';
import { scalarOf } from '../ops';
import { scalarAlone, valueAlone } from './ahead';
import { collect } from './collect';
import type { Target } from './builder';
import type { StatementCompilerLike } from './statement-types';
import { assignTo } from './stores';
import type { Eval, Step } from './types';
import { ownScalar, variableRef } from './variables';

class ForState {
	/** The value being stored into the counter. */
	value: Value = EMPTY;
	up = true;
	endNum: number | null = null;
	stepNum: number | null = null;
	end: Value = EMPTY;
	step: Value = EMPTY;

	/** `ready` is false for a loop whose end and step nothing has set yet: its `Next` raises 92. */
	constructor(
		public ready: boolean,
		private readonly basic: boolean,
	) {}

	setEnd(end: Value): void {
		this.end = end;
		this.endNum = end.vt === 2 || end.vt === 3 || end.vt === 5 ? end.v : null;
	}

	setStep(step: Value, s: VbaSession): void {
		this.step = step;
		this.up = toDbl(step, s) >= 0;
		this.stepNum = step.vt === 2 || step.vt === 3 ? step.v : null;
	}

	/** True once the counter has passed the end; error 94 when either is Null (plain Basic ends). */
	done(v: Value, s: VbaSession): boolean {
		const c = cmp(v, this.end, 0, true, s);
		if (c === null) {
			if (this.basic) return true;
			throw new VbaRuntimeError(94);
		}
		return this.up ? c > 0 : c < 0;
	}
}

/** The types a Variant counter takes, from the one every other widens to. */
const WIDTHS: readonly number[] = [
	VT.Byte,
	VT.Integer,
	VT.Long,
	VT.LongLong,
	VT.Double,
	VT.Currency,
	VT.Date,
	VT.Decimal,
];

/** How wide the counter has to be for `v`: Boolean counts as Integer, Single and text as Double. */
function widthOf(v: Value): number {
	switch (v.vt) {
		case VT.Empty:
			return 0;
		case VT.Null:
			throw new VbaRuntimeError(94);
		case VT.Boolean:
			return 1;
		case VT.Single:
		case VT.String:
			return WIDTHS.indexOf(VT.Double);
		default: {
			const at = WIDTHS.indexOf(v.vt);
			if (at < 0) throw new VbaRuntimeError(13);
			return at;
		}
	}
}

/** The type of a Variant counter. A Decimal start with another end counts in dates, as in Excel. */
function counterType(start: Value, end: Value, step: Value | null): number {
	const from = widthOf(start);
	const to = widthOf(end);
	const decimal = WIDTHS.length - 1;
	const both = from === decimal && to !== decimal ? decimal - 1 : Math.max(from, to);
	return WIDTHS[step ? Math.max(both, widthOf(step)) : both] as number;
}

/** Counters whose missing Step is 1 even in a loop that never started; for others it is 0. */
const COUNTS_BY_ONE: ReadonlySet<number> = new Set([VT.Integer, VT.Long, VT.LongLong]);

function readBack(
	counter: Eval,
	f: Frame,
	then: (v: Value) => number | undefined,
): MaybePromise<number | undefined> {
	const v = counter(f);
	return v instanceof Promise ? v.then(then) : then(v);
}

/** The declared type of the counter, null for a Variant (and for plain Basic, which has no other). */
function declaredType(c: StatementCompilerLike, s: ForStatement): number | null {
	const type = c.x.ctx.typeOf(s.counter);
	return type.kind === 'scalar' && c.x.ctx.module.basic !== true ? type.vt : null;
}

/** The loop's state, which Excel keeps from one run of the loop to the next. */
function stateOf(
	s: ForStatement,
	id: number,
	vt: number | null,
	basic: boolean,
	f: Frame,
): ForState {
	const known = f.loops[id] as ForState | undefined;
	if (known) return known;
	const st = new ForState(vt !== null, basic);
	if (vt !== null) {
		st.setEnd(letAs(vt, vInt(0), f.session));
		st.setStep(letAs(vt, vInt(!s.step && COUNTS_BY_ONE.has(vt) ? 1 : 0), f.session), f.session);
	}
	f.loops[id] = st;
	return st;
}

type Go = (f: Frame, st: ForState) => MaybePromise<number | undefined>;

/** Start, end and step for a declared counter, which `run` then stores and tests. */
function declaredStart(c: StatementCompilerLike, s: ForStatement, vt: number, run: Go): Go {
	const from = scalarAlone(c.x, s.start);
	const to = scalarAlone(c.x, s.end);
	// A field as the counter: its record has to be there before the end is evaluated.
	const place = s.counter.kind === 'MemberAccess' ? c.x.ref(s.counter) : null;
	const by: Eval = s.step ? scalarAlone(c.x, s.step) : () => vInt(1);
	return (f, st) => {
		const { session } = f;
		return andThen(from(f), (a) => {
			const first = letAs(vt, a, session);
			const end = () => to(f);
			return andThen(place ? andThen(place(f), end) : end(), (b) => {
				st.setEnd(letAs(vt, b, session));
				return andThen(by(f), (d) => {
					st.setStep(letAs(vt, d, session), session);
					st.value = first;
					return run(f, st);
				});
			});
		});
	};
}

/** Start, end and step for a Variant counter, stored before the end and step are converted. */
function variantStart(c: StatementCompilerLike, s: ForStatement, store: Eval, check: Go): Go {
	const parts = [valueAlone(c.x, s.start), valueAlone(c.x, s.end)];
	if (s.step) parts.push(valueAlone(c.x, s.step));
	const basic = c.x.ctx.module.basic === true;
	const begin = (f: Frame, st: ForState, vals: readonly Value[]) => {
		const [first, end, step] = vals as [Value, Value, Value?];
		const vt = basic ? null : counterType(first, end, step ?? null);
		const as = (v: Value): Value => {
			// Text becomes a date only when it reads as one: "1" does not.
			if (vt === VT.Date && v.vt === VT.String && !toBool(isDate(v, f.session), f.session))
				throw new VbaRuntimeError(13);
			return vt === null ? v : letAs(vt, v, f.session);
		};
		st.value = as(first);
		return andThen(store(f), () => {
			st.setEnd(as(end));
			st.setStep(as(step ?? vInt(1)), f.session);
			st.ready = true;
			return check(f, st);
		});
	};
	return (f, st) =>
		andThen(collect(parts, f), (list) => {
			// Objects give their default members from the step back to the start.
			const scalars = list.map((v) => () => scalarOf(v, f.run)).reverse();
			return andThen(collect(scalars, f), (vals) => begin(f, st, vals.reverse()));
		});
}

export function forInit(c: StatementCompilerLike, s: ForStatement, id: number, exit: Target): void {
	const vt = declaredType(c, s);
	const basic = c.x.ctx.module.basic === true;
	const counter = c.x.value(s.counter);
	const store = assignTo(c.x, s.counter, 'let', (f) => (f.loops[id] as ForState).value);
	const check: Go = (f, st) =>
		readBack(counter, f, (v) => (st.done(v, f.session) ? exit.pc : undefined));
	const start =
		vt === null
			? variantStart(c, s, store, check)
			: declaredStart(c, s, vt, (f, st) => andThen(store(f), () => check(f, st)));
	c.at(s);
	c.b.emit((f) => start(f, stateOf(s, id, vt, basic, f)));
}

export function forNext(c: StatementCompilerLike, s: ForStatement, id: number, body: Target): void {
	const vt = declaredType(c, s);
	const basic = c.x.ctx.module.basic === true;
	const counter = c.x.value(s.counter);
	const strict = !isVariant(c.x.ctx.typeOf(s.counter));
	const store = assignTo(c.x, s.counter, 'let', (f) => (f.loops[id] as ForState).value);
	const b = c.x.ctx.binding(s.counter);
	const local =
		s.counter.kind === 'Name' &&
		(b?.kind === 'variable' || b?.kind === 'implicit' || b?.kind === 'param')
			? variableRef(c.x.ctx, b.symbol)
			: null;
	const slow = (f: Frame, st: ForState, cur: Value): MaybePromise<number | undefined> =>
		andThen(scalarOf(cur, f.run), (v) => step(f, st, v));
	const step = (f: Frame, st: ForState, cur: Value): MaybePromise<number | undefined> => {
		st.value = add(cur, st.step, strict, f.session);
		const check = (v: Value) => (st.done(v, f.session) ? undefined : body.pc);
		const r = store(f);
		return r instanceof Promise
			? r.then(() => readBack(counter, f, check))
			: readBack(counter, f, check);
	};
	const count: Step = (f) => {
		const st = stateOf(s, id, vt, basic, f);
		// A jump into the body, or a For statement that failed under Resume Next.
		if (!st.ready) throw new VbaRuntimeError(92);
		if (local && st.stepNum !== null && st.endNum !== null) {
			const cell = local(f);
			const cur = cell.get();
			if (cur.vt === 3 || cur.vt === 2) {
				const next = cur.v + st.stepNum;
				const long = cur.vt === 3 || st.step.vt === 3;
				if (long ? next >= -2147483648 && next <= 2147483647 : next >= -32768 && next <= 32767) {
					cell.set(long ? vLng(next) : vInt(next));
					const now = cell.get();
					if (now.vt === 2 || now.vt === 3) {
						const over = st.up ? now.v > st.endNum : now.v < st.endNum;
						return over ? undefined : body.pc;
					}
					return st.done(now, f.session) ? undefined : body.pc;
				}
			}
			return slow(f, st, cur);
		}
		const cur = counter(f);
		return cur instanceof Promise ? cur.then((v) => slow(f, st, v)) : slow(f, st, cur);
	};
	// The usual counter, a local Long, counts here until it would overflow.
	const own = b?.kind === 'variable' && vt === VT.Long ? ownScalar(b.symbol) : null;
	if (own === null) {
		c.b.emit(count);
		return;
	}
	c.b.emit((f) => {
		const st = f.loops[id] as ForState | undefined;
		if (!st?.ready || st.stepNum === null || st.endNum === null) return count(f);
		const cell = f.slots[own] as ScalarCell;
		const n = (cell.value as VLng).v + st.stepNum;
		if (n < -2147483648 || n > 2147483647) return count(f);
		cell.value = vLng(n);
		return (st.up ? n > st.endNum : n < st.endNum) ? undefined : body.pc;
	});
}
