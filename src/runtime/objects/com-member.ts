// Members of the built-in COM objects (Dictionary, RegExp and its collections) as Excel calls
// them through late binding. A read-only property assigned raises 450 (not VBA's 383); one read
// with arguments it does not take reads the property, then indexes the object it returns through
// that object's default member (`m.SubMatches(0)`), or raises 451 when it returns no object
// (`d.Keys(0)`; `d.Keys()(0)` indexes the array).
import { VbaRuntimeError } from '../errors';
import type { MemberDef } from '../host-class';
import type { Value } from '../value';

/** Error 450: an assignment to a read-only member. */
export const readOnly = (): never => {
	throw new VbaRuntimeError(450);
};

/** A read-only property without parameters. */
export function readOnlyProperty<S>(read: (self: S) => Value): MemberDef<S> {
	return {
		get(self, args) {
			const v = read(self);
			if (args.length === 0) return v;
			if (v.vt !== 9 || v.v === null) throw new VbaRuntimeError(451);
			return v.v.get('', args);
		},
		let: readOnly,
	};
}
