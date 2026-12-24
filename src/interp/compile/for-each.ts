// `For Each element In group` ([MS-VBAL] 5.4.2.4) over the runtime's shared cursor: an array's
// elements in storage order (locked against ReDim until the loop ends), or what an object
// enumerates (a Collection, a host collection, a class with a NewEnum member).
//
// What Excel does with the variable and the group (conformance cases for_each_variable and
// for_each_group): the variable is cleared at the end of the loop, and by an element it cannot
// hold. A group no variable holds lives until the loop starts again or the procedure ends.
import type { ForEachStatement } from '../../lang/index';
import { ForEachCursor, VbaRuntimeError, type LoopRange, type Value } from '../../runtime/index';
import { isTrappable } from '../../exec/outcome';
import { isVariant } from '../../semantic/index';
import { andThen, type MaybePromise } from '../async';
import { isVariantPlace } from '../storage';
import { closeCursor, type Frame } from '../frame';
import type { Target } from './builder';
import type { StatementCompilerLike } from './statement-types';
import { assignTo } from './stores';

export function forEachInit(
	c: StatementCompilerLike,
	s: ForEachStatement,
	id: number,
	range: LoopRange,
): void {
	const group = c.x.value(s.collection);
	const { basic } = c.x.ctx.module;
	const temporary = !basic && !c.x.isVariable(s.collection);
	const takes = basic ? null : lentVariable(c, s);
	c.at(s);
	c.b.emit((f) => {
		closeCursor(f, id);
		const v = group(f);
		const begin = (g: Value) => {
			if (temporary) f.holdGroup(id, g);
			takes?.(f);
			try {
				f.loops[id] = new ForEachCursor(g, basic ? undefined : range);
			} catch (e) {
				// Under Resume Next the body runs once without an element (as in Office).
				f.loops[id] = ForEachCursor.broken(g);
				throw e;
			}
			return undefined;
		};
		return v instanceof Promise ? v.then(begin) : begin(v);
	});
}

/** A ByRef Variant parameter given a variable of another type is no place for elements: error 13. */
function lentVariable(c: StatementCompilerLike, s: ForEachStatement): ((f: Frame) => void) | null {
	const b = c.x.ctx.binding(s.element);
	if (b?.kind !== 'param' || !isVariant(c.x.ctx.typeOf(s.element))) return null;
	const variable = c.x.ref(s.element);
	return (f) => {
		const ref = variable(f);
		if (ref instanceof Promise) return;
		if (!isVariantPlace(ref)) throw new VbaRuntimeError(13);
	};
}

/**
 * Fetches the first element, or at `Next` (with `body`) the next one. An error in `Next`, such as
 * for the Variant that holds the array itself, leaves the loop and the array as locked as it was.
 */
export function forEachNext(
	c: StatementCompilerLike,
	s: ForEachStatement,
	id: number,
	exit: Target,
	body?: Target,
): void {
	const { basic } = c.x.ctx.module;
	const current = (f: Frame) => (f.loops[id] as ForEachCursor).current;
	const asObject = assignTo(c.x, s.element, 'set', current);
	const asValue = assignTo(c.x, s.element, 'let', current);
	const type = c.x.ctx.typeOf(s.element);
	const isObject = type.kind === 'object';
	const none: Value = isObject ? { vt: 9, v: null } : { vt: 0 };
	const clear = basic ? null : assignTo(c.x, s.element, isObject ? 'set' : 'let', () => none);
	const store = (f: Frame, cursor: ForEachCursor): MaybePromise<number | undefined> => {
		if (cursor.broken) return body?.pc;
		const failed = (e: unknown): MaybePromise<never> => {
			if (!clear || !isTrappable(e)) throw e;
			return andThen(clear(f), () => {
				throw e;
			});
		};
		if (isObject && cursor.current.vt !== 9 && !basic) {
			const e = new VbaRuntimeError(424);
			// A variable of a class keeps what it holds, one declared As Object does not.
			if (type.kind === 'object' && type.className !== null) throw e;
			return failed(e);
		}
		try {
			const r = (cursor.current.vt === 9 ? asObject : asValue)(f);
			return r instanceof Promise ? r.then(() => body?.pc, failed) : body?.pc;
		} catch (e) {
			return failed(e);
		}
	};
	const advance = (f: Frame, cursor: ForEachCursor): MaybePromise<number | undefined> => {
		const r = f.run.answer(cursor.next());
		const step = (more: boolean) => {
			if (more) return store(f, cursor);
			return clear ? andThen(clear(f), () => exit.pc) : exit.pc;
		};
		return r instanceof Promise ? r.then(step) : step(r);
	};
	c.b.emit((f) => {
		const cursor = f.loops[id] as ForEachCursor | undefined;
		// Only a jump into the body reaches `Next` without a loop: error 92.
		if (!cursor && body && !basic) throw new VbaRuntimeError(92);
		if (!cursor || (cursor.broken && body && basic)) return exit.pc;
		const failed = (e: unknown): MaybePromise<never> => {
			if (body) cursor.abandon();
			// The `Next` of a loop that never started clears the variable too.
			if (cursor.broken && clear && isTrappable(e))
				return andThen(clear(f), () => {
					throw e;
				});
			// An array given to a ByRef Variant parameter takes no element (error 13, not 458).
			if (e instanceof VbaRuntimeError && e.number === 458) throw new VbaRuntimeError(13);
			throw e;
		};
		try {
			const r = advance(f, cursor);
			return r instanceof Promise ? r.catch(failed) : r;
		} catch (e) {
			return failed(e);
		}
	});
}
