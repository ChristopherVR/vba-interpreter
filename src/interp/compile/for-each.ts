// `For Each element In group` ([MS-VBAL] 5.4.2.4): over an array's elements in storage order, or
// over what an object enumerates (a Collection, a host collection, a class with a NewEnum member).
import type { ForEachStatement } from '../../lang/index';
import { VbaRuntimeError, type Value, type VbaArray } from '../../runtime/index';
import type { MaybePromise } from '../async';
import type { Frame } from '../frame';
import { objectOf } from '../objects/members';
import type { Target } from './builder';
import type { StatementCompilerLike } from './statement-types';
import { assignTo } from './stores';

class EachState {
	i = 0;
	current: Value = { vt: 0 };
	/**
	 * Set for an unallocated array: the loop raised 92, and when Resume Next continues into the
	 * loop VBA runs the body once without assigning the element, as Excel does.
	 */
	broken = false;
	constructor(
		readonly array: VbaArray | null,
		readonly items: Iterator<Value> | AsyncIterator<Value> | null,
	) {}
}

function start(v: Value): EachState {
	if (v.vt === 8192) return new EachState(v.v, null);
	const items = objectOf(v).enumerate?.();
	if (!items) throw new VbaRuntimeError(438);
	const it =
		Symbol.asyncIterator in items
			? (items as AsyncIterable<Value>)[Symbol.asyncIterator]()
			: (items as Iterable<Value>)[Symbol.iterator]();
	return new EachState(null, it);
}

export function forEachInit(c: StatementCompilerLike, s: ForEachStatement, id: number): void {
	const group = c.x.value(s.collection);
	c.at(s);
	c.b.emit((f) => {
		const v = group(f);
			const begin = (g: Value) => {
				const st = start(g);
				f.loops[id] = st;
				if (st.array && st.array.rank === 0) {
					st.broken = true;
					throw new VbaRuntimeError(92);
				}
				return undefined;
			};
		return v instanceof Promise ? v.then(begin) : begin(v);
	});
}

export function forEachNext(c: StatementCompilerLike, s: ForEachStatement, id: number, exit: Target): void {
	const current = (f: Frame) => (f.loops[id] as EachState).current;
	const asObject = assignTo(c.x, s.element, 'set', current);
	const asValue = assignTo(c.x, s.element, 'let', current);
	const store = (f: Frame, st: EachState, v: Value): MaybePromise<number | undefined> => {
		st.current = v;
		const r = (v.vt === 9 ? asObject : asValue)(f);
		return r instanceof Promise ? r.then(() => undefined) : undefined;
	};
	c.b.emit((f) => {
			const st = f.loops[id] as EachState | undefined;
			if (!st || st.broken) {
				if (!st || st.i > 0) return exit.pc;
				st.i = 1;
				return undefined;
			}
		if (st.array) {
			const data = st.array.data;
			if (st.i >= data.length) return exit.pc;
			return store(f, st, data[st.i++] as Value);
		}
		const r = (st.items as Iterator<Value> | AsyncIterator<Value>).next();
		const step = (res: IteratorResult<Value>) => (res.done ? exit.pc : store(f, st, res.value));
		return r instanceof Promise ? r.then(step) : step(r);
	});
}
