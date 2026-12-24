// Stores to a name that is no variable of the program: one run time resolves (a host's global, or
// an implicit local), and the assignable names of VBA's library.
import { VbaRuntimeError, type Value } from '../../runtime/index';
import type { Binding, LibraryFunction } from '../../semantic/index';
import { andThen } from '../async';
import { scalarOf } from '../ops';
import type { Compiler, Eval } from './types';

export function dynamicStore(
	x: Compiler,
	b: Extract<Binding, { kind: 'dynamic' }>,
	kind: 'let' | 'set' | 'basic',
	value: Eval,
): Eval {
	const n = x.dynamics.of(b.name, b.document, b.fallback);
	return (f) => {
		const v = value(f);
		// Decide after evaluation. A host Let would read an object's default
		// property even when the name turns out to be an implicit local.
		const put = (val: Value) => {
			const access = kind === 'basic' ? (val.vt === 9 ? 'set' : 'let') : kind;
			return x.dynamics.access(n, f, access, [], undefined, val);
		};
		return v instanceof Promise ? v.then(put) : put(v);
	};
}

/** `Date = d`, `Time = t`, `Calendar = c`: the assignable names of VBA's library. */
export function libraryStore(
	x: Compiler,
	entry: LibraryFunction,
	kind: 'let' | 'set',
	value: Eval,
): Eval {
	const store = kind === 'let' ? x.ctx.services.library.setter(entry) : undefined;
	if (!store)
		return () => {
			throw new VbaRuntimeError(5, 'Invalid assignment target');
		};
	return (f) =>
		andThen(value(f), (v) => andThen(scalarOf(v, f.run), (simple) => store(f.session, simple)));
}
