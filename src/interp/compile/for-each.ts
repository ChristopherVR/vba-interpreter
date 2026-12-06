// `For Each element In group` ([MS-VBAL] 5.4.2.4) over the runtime's shared cursor: an array's
// elements in storage order (locked against ReDim until the loop ends), or what an object
// enumerates (a Collection, a host collection, a class with a NewEnum member).
import type { ForEachStatement } from '../../lang/index';
import { ForEachCursor, type Value } from '../../runtime/index';
import type { MaybePromise } from '../async';
import { closeCursor, type Frame } from '../frame';
import type { Target } from './builder';
import type { StatementCompilerLike } from './statement-types';
import { assignTo } from './stores';

export function forEachInit(c: StatementCompilerLike, s: ForEachStatement, id: number): void {
	const group = c.x.value(s.collection);
	c.at(s);
	c.b.emit((f) => {
		closeCursor(f, id);
		const v = group(f);
		const begin = (g: Value) => {
			try {
				f.loops[id] = new ForEachCursor(g);
			} catch (e) {
				// Under Resume Next the body runs once without an element (as in Office).
				f.loops[id] = ForEachCursor.broken();
				throw e;
			}
			return undefined;
		};
		return v instanceof Promise ? v.then(begin) : begin(v);
	});
}

export function forEachNext(
	c: StatementCompilerLike,
	s: ForEachStatement,
	id: number,
	exit: Target,
): void {
	const current = (f: Frame) => (f.loops[id] as ForEachCursor).current;
	const asObject = assignTo(c.x, s.element, 'set', current);
	const asValue = assignTo(c.x, s.element, 'let', current);
	const store = (f: Frame, cursor: ForEachCursor): MaybePromise<number | undefined> => {
		if (cursor.broken) return undefined;
		const r = (cursor.current.vt === 9 ? asObject : asValue)(f);
		return r instanceof Promise ? r.then(() => undefined) : undefined;
	};
	c.b.emit((f) => {
		const cursor = f.loops[id] as ForEachCursor | undefined;
		if (!cursor) return exit.pc;
		const r = cursor.next();
		const step = (more: boolean) => (more ? store(f, cursor) : exit.pc);
		return r instanceof Promise ? r.then(step) : step(r);
	});
}
