// `For counter = start To end [Step step]` ([MS-VBAL] 5.4.2.3). Start, end and step are evaluated
// once; the counter is stored through its declared type each round. Integer and Long counters with
// integral steps take a fast path that falls back to the runtime's operators on overflow.
import type { ForStatement } from '../../lang/index';
import {
	VbaRuntimeError,
	add,
	cmp,
	toDbl,
	vInt,
	vLng,
	type Value,
	type VbaSession,
} from '../../runtime/index';
import { isVariant } from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import type { Frame } from '../frame';
import { scalarOf } from '../ops';
import { collect } from './collect';
import type { Target } from './builder';
import type { StatementCompilerLike } from './statement-types';
import { assignTo } from './stores';
import type { Eval } from './types';
import { variableRef } from './variables';

class ForState {
	/** The value being stored into the counter. */
	value: Value;
	readonly up: boolean;
	readonly endNum: number | null;
	readonly stepNum: number | null;

	constructor(
		start: Value,
		readonly end: Value,
		readonly step: Value,
		s: VbaSession,
		private readonly basic: boolean,
	) {
		this.value = start;
		this.up = toDbl(step, s) >= 0;
		this.endNum = end.vt === 2 || end.vt === 3 || end.vt === 5 ? end.v : null;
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

const ONE: Eval = () => vInt(1);

function readBack(
	counter: Eval,
	f: Frame,
	then: (v: Value) => number | undefined,
): MaybePromise<number | undefined> {
	const v = counter(f);
	return v instanceof Promise ? v.then(then) : then(v);
}

export function forInit(c: StatementCompilerLike, s: ForStatement, id: number, exit: Target): void {
	const parts = [c.x.scalar(s.start), c.x.scalar(s.end), s.step ? c.x.scalar(s.step) : ONE];
	const counter = c.x.value(s.counter);
	const basic = c.x.ctx.module.basic === true;
	const store = assignTo(c.x, s.counter, 'let', (f) => (f.loops[id] as ForState).value);
	c.at(s);
	c.b.emit((f) => {
		const list = collect(parts, f);
		const begin = (vals: Value[]): MaybePromise<number | undefined> => {
			const st = new ForState(
				vals[0] as Value,
				vals[1] as Value,
				vals[2] as Value,
				f.session,
				basic,
			);
			f.loops[id] = st;
			const check = (v: Value) => (st.done(v, f.session) ? exit.pc : undefined);
			const r = store(f);
			return r instanceof Promise
				? r.then(() => readBack(counter, f, check))
				: readBack(counter, f, check);
		};
		return list instanceof Promise ? list.then(begin) : begin(list);
	});
}

export function forNext(c: StatementCompilerLike, s: ForStatement, id: number, body: Target): void {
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
	c.b.emit((f) => {
		const st = f.loops[id] as ForState | undefined;
		// A jump into the body, or a For statement that failed under Resume Next.
		if (!st) throw new VbaRuntimeError(92);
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
	});
}
