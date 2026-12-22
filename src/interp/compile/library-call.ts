// A call of a VBA library function: its arguments, objects' default members read first when they
// may answer later, then the runtime's function.
import { lenOfType, settleArguments } from '../../runtime/index';
import type { Invocation } from '../../semantic/index';
import { andThen } from '../async';
import { mayWait } from '../objects/members';
import { addressCall } from './addresses';
import { libraryArgs } from './args';
import type { Compiler, Eval } from './types';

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
	// An object whose default member may answer later is asked before the function runs.
	const call: typeof run = (args, rest, f) =>
		andThen(settleArguments(name, args, mayWait, 0, f.run.awaits), (given) =>
			andThen(settleArguments(name, rest, mayWait, given.length, f.run.awaits), (more) =>
				f.run.answer(run(given, more, f)),
			),
		);
	const values = libraryArgs(x, inv.site);
	return (f) => {
		const a = values(f);
		if (a instanceof Promise) return a.then((r) => call(r.args, r.rest, f));
		return call(a.args, a.rest, f);
	};
}
