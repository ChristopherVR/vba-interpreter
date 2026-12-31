// A call of a VBA library function: its arguments, objects' default members read first when they
// may answer later, then the runtime's function.
import type { Argument } from '../../lang/index';
import {
	MISSING,
	lenOfType,
	settleArguments,
	toLng,
	toStr,
	withErrorsByName,
	type Value,
} from '../../runtime/index';
import type { CallSite, Invocation } from '../../semantic/index';
import { andThen } from '../async';
import { whileAllHeld } from '../holding';
import type { LibraryCall } from '../library';
import { callByName } from '../objects/call-by-name';
import { classInstanceOf } from '../objects/class-instance';
import { mayWait } from '../objects/members';
import { scalarOf } from '../ops';
import { addressCall } from './addresses';
import { lateArgs, libraryArgs } from './args';
import type { Compiler, Eval } from './types';

/** Whether a default member the function reads may drop another of its arguments. */
function drops(x: Compiler, site: CallSite): boolean {
	const given = [...site.params.map((a) => a?.expression), ...site.rest];
	return given.filter((e) => e && x.ctx.typeOf(e).kind !== 'scalar').length > 1;
}

/** An argument `settleArguments` may have to look into. */
const asked = (v: Value | undefined): boolean => v !== undefined && (v.vt === 9 || v.vt === 8192);

const isObject = (v: Value | undefined): boolean => v?.vt === 9;

export function libraryCall(x: Compiler, inv: Extract<Invocation, { kind: 'library' }>): Eval {
	if (inv.typedLength !== undefined) {
		const size = lenOfType(inv.typedLength);
		return () => size;
	}
	const address = addressCall(x, inv.entry, inv.site);
	if (address) return address;
	const run = x.ctx.services.library.compile(
		inv.entry,
		x.ctx.module,
		inv.typedArgument ?? false,
		inv.arrayBase,
	);
	const { name } = inv.entry;
	if (name === 'CallByName') return byName(x, inv.site, run);
	// An object whose default member may answer later is asked before the function runs.
	const call: typeof run = (args, rest, f) => {
		if (!args.some(asked) && !rest.some(asked)) return f.run.answer(run(args, rest, f));
		return andThen(settleArguments(name, args, mayWait, 0, f.run.awaits), (given) =>
			andThen(settleArguments(name, rest, mayWait, given.length, f.run.awaits), (more) =>
				f.run.answer(run(given, more, f)),
			),
		);
	};
	const values = libraryArgs(x, name, inv.site);
	if (inv.site.params.length + inv.site.rest.length > 1 && drops(x, inv.site))
		return (f) =>
			andThen(values(f), ({ args, rest }) =>
				args.some(isObject) || rest.some(isObject)
					? whileAllHeld([...args, ...rest], () => call(args, rest, f))
					: call(args, rest, f),
			);
	return (f) => {
		const a = values(f);
		if (a instanceof Promise) return a.then((r) => call(r.args, r.rest, f));
		return call(a.args, a.rest, f);
	};
}

/** `CallByName`: an object of the program takes the caller's variables, any other their values. */
function byName(x: Compiler, site: CallSite, run: LibraryCall): Eval {
	const sources = [...site.params.map((a) => a?.expression ?? null), ...site.rest];
	const argsOf = lateArgs(
		x,
		sources.map((value) => ({ value, name: null, byVal: false }) as unknown as Argument),
	);
	const fixed = site.params.length;
	return (f) =>
		andThen(argsOf(f), ({ refs }) => {
			const [o, name, type] = refs.map((r) => r?.get());
			const rest = refs.slice(fixed);
			const instance = o && classInstanceOf(o);
			if (!instance || !name || !type || o?.vt !== 9 || o.v === null)
				return whileAllHeld(refs, () =>
					f.run.answer(
						run(
							refs.slice(0, fixed).map((r) => r?.get()),
							rest.map((r) => r?.get() ?? MISSING),
							f,
						),
					),
				);
			const object = o.v;
			return whileAllHeld(refs, () =>
				andThen(scalarOf(name, f.run), (n) =>
					andThen(scalarOf(type, f.run), (t) =>
						withErrorsByName(() =>
							callByName(instance, object, toStr(n, f.session), toLng(t, f.session), rest, f.run),
						),
					),
				),
			);
		});
}
