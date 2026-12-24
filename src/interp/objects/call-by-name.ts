// `CallByName` on an object of the program: a late-bound call, so variables among its arguments go
// by reference. Its call type asks for one kind of member only (conformance case late_callbyname):
// `VbMethod` finds no property and `VbGet` no Function; both together find either.
import {
	VB_GET,
	VB_LET,
	VB_METHOD,
	VB_SET,
	VbaRuntimeError,
	type Ref,
	type VbaObject,
} from '../../runtime/index';
import type { MaybeValue } from '../async';
import type { RunContext } from '../run-context';
import type { ClassInstance } from './class-instance';
import { member } from './members';

export function callByName(
	instance: ClassInstance,
	o: VbaObject,
	name: string,
	type: number,
	args: readonly (Ref | null)[],
	run: RunContext,
): MaybeValue {
	const last = args.at(-1)?.get();
	switch (type) {
		case VB_METHOD:
			return member(o, name, 'call', args, undefined, run);
		case VB_GET:
			if (instance.hasMethod(name)) throw new VbaRuntimeError(450);
			return member(o, name, 'get', args, undefined, run);
		case VB_METHOD | VB_GET:
			return member(o, name, 'get', args, undefined, run);
		case VB_LET:
			if (!last) throw new VbaRuntimeError(450);
			return member(o, name, 'let', args.slice(0, -1), undefined, run, last);
		case VB_SET:
			if (last?.vt !== 9) throw new VbaRuntimeError(424);
			return member(o, name, 'set', args.slice(0, -1), undefined, run, last);
		default:
			throw new VbaRuntimeError(5);
	}
}
