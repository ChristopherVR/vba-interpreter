// The patterns whose matching is not known well enough to reproduce. The engine (regexp-engine.ts)
// backtracks as ECMAScript does, which is VBScript's matching except in two ways known from Excel
// (conformance case regexp_submatches); a pattern that could tell them apart is refused with error
// 445, never approximated:
//
// - VBScript keeps a group's capture from an earlier repetition when a later one does not set it
//   ("(?:(a)|b)+" on "ab" gives "a"); ECMAScript clears it. A capture group that might not take
//   part in every repetition of a group repeated more than once is refused, as is a back
//   reference to a group from inside that group within such a repetition;
// - VBScript accepts a repetition that matches nothing and stops there ("(a*)*" captures "" and
//   "(?:|a)*" matches ""); ECMAScript rejects it and goes on. A variable repetition of something
//   that can match nothing is refused, unless it only asserts (lookaheads) and captures nothing.
import { notSupported } from '../errors';
import type { ReNode } from './regexp-syntax';

/** True when the node can match the empty string. */
function nullable(n: ReNode): boolean {
	switch (n.kind) {
		case 'char':
		case 'set':
			return false;
		case 'assert':
		case 'look':
		case 'backref':
			return true;
		case 'group':
		case 'nc':
			return nullable(n.body);
		case 'seq':
			return n.items.every(nullable);
		case 'alt':
			return n.options.some(nullable);
		case 'repeat':
			return n.min === 0 || nullable(n.body);
	}
}

/** True when the node only asserts: it never consumes a character. */
function zeroWidth(n: ReNode): boolean {
	switch (n.kind) {
		case 'assert':
		case 'look':
			return true;
		case 'group':
		case 'nc':
		case 'repeat':
			return zeroWidth(n.body);
		case 'seq':
			return n.items.every(zeroWidth);
		case 'alt':
			return n.options.every(zeroWidth);
		default:
			return false;
	}
}

function captures(n: ReNode): boolean {
	switch (n.kind) {
		case 'group':
			return true;
		case 'look':
		case 'nc':
		case 'repeat':
			return captures(n.body);
		case 'seq':
			return n.items.some(captures);
		case 'alt':
			return n.options.some(captures);
		default:
			return false;
	}
}

/** Where a node sits: inside a repetition, and whether it may skip one of its iterations. */
interface Context {
	/** Inside a group repeated more than once. */
	readonly looped: boolean;
	/** Inside such a group, behind an alternative, an optional repetition or a lookahead. */
	readonly conditional: boolean;
	/** The groups open around the node that are inside such a repetition. */
	readonly loopedGroups: ReadonlySet<number>;
}

const TOP: Context = { looped: false, conditional: false, loopedGroups: new Set() };

/** Refuses what VBScript may match differently (see the module comment). */
function check(n: ReNode, ctx: Context): void {
	const branch = (c: Context): Context => (c.looped ? { ...c, conditional: true } : c);
	switch (n.kind) {
		case 'group': {
			if (ctx.conditional)
				notSupported('A RegExp capture group that may skip a repetition of its enclosing group');
			const inner = ctx.looped
				? { ...ctx, loopedGroups: new Set([...ctx.loopedGroups, n.index]) }
				: ctx;
			return check(n.body, inner);
		}
		case 'backref':
			if (ctx.loopedGroups.has(n.index))
				notSupported('A RegExp back reference to its own group inside a repetition');
			return;
		case 'look':
			return check(n.body, branch(ctx));
		case 'nc':
			return check(n.body, ctx);
		case 'seq':
			for (const item of n.items) check(item, ctx);
			return;
		case 'alt':
			for (const option of n.options) check(option, branch(ctx));
			return;
		case 'repeat': {
			// A lone back reference has no choice to make: empty or not, both engines stop alike.
			const choice = n.body.kind !== 'backref' && nullable(n.body);
			if (n.max > n.min && choice && !(zeroWidth(n.body) && !captures(n.body)))
				notSupported('A RegExp repetition of something that can match nothing');
			let inner = n.min === 0 ? branch(ctx) : ctx;
			if (n.max > 1) inner = { ...inner, looped: true };
			return check(n.body, inner);
		}
		default:
			return;
	}
}

/** Error 445 for a pattern VBScript may match differently from the engine. */
export const refuseDifferences = (root: ReNode): void => check(root, TOP);
