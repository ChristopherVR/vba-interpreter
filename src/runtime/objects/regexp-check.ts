// The one construct whose matching is not known: a back reference to a group from inside that
// same group within a repetition ("(a\\1)+"), where the group is open again but captured before.
// It is refused with error 445, never guessed. ECMA-262 clears a group at each round, but VBScript
// keeps it (regexp-engine.ts), so that edition does not settle it. [MS-ES3] records where JScript
// departs from it, but only for JScript: Microsoft's scripting documentation calls the syntax of
// the two languages identical and says nothing of their matching.
import { notSupported } from '../errors';
import type { ReNode } from './regexp-syntax';

/** Error 445 for a pattern whose matching in VBScript is not known. */
export function refuseUnknown(root: ReNode): void {
	const check = (n: ReNode, looped: boolean, open: ReadonlySet<number>): void => {
		switch (n.kind) {
			case 'group':
				return check(n.body, looped, looped ? new Set([...open, n.index]) : open);
			case 'backref':
				if (open.has(n.index))
					notSupported('A RegExp back reference to its own group inside a repetition');
				return;
			case 'look':
			case 'nc':
				return check(n.body, looped, open);
			case 'repeat':
				return check(n.body, looped || n.max > 1, open);
			case 'seq':
				for (const item of n.items) check(item, looped, open);
				return;
			case 'alt':
				for (const option of n.options) check(option, looped, open);
				return;
			default:
				return;
		}
	};
	check(root, false, new Set());
}
