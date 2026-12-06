// VBScript.RegExp, the regular expression object `CreateObject("VBScript.RegExp")` makes: Pattern,
// Global, IgnoreCase, MultiLine, Test, Execute and Replace, and the MatchCollection, Match and
// SubMatches objects Execute returns. Behaviour follows what Excel shows through COM (conformance
// cases regexp_*): a bad pattern raises 5017 to 5021 when it is used, not when it is set; Null
// arguments and property values raise 13; an index out of range raises 5; assigning a read-only
// member raises 450. Patterns run on the runtime's own backtracking engine (regexp-engine.ts),
// whose every step counts against the run's time and work limits; error 445 refuses a pattern
// whose matching may differ from VBScript's (regexp-check.ts).
import { scalar, toBool, toLng, toStr } from '../coerce';
import { chargeWork, type VbaEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import type { VbaObject } from '../host';
import { hostClass, type MemberDef } from '../host-class';
import type { VbaSession } from '../session';
import { EMPTY, given, vBool, vLng, vObj, vStr, type Value } from '../value';
import { readOnly, readOnlyProperty as property } from './com-member';
import { findMatches, replaceMatches, testPattern, type MatchData } from './regexp-match';
import { compilePattern, type CompiledPattern } from './regexp-program';

interface RegExpState {
	readonly env: VbaEnv;
	pattern: string;
	global: boolean;
	ignoreCase: boolean;
	multiLine: boolean;
	/** The last compiled pattern and the settings it was compiled with. */
	cache: { readonly key: string; readonly compiled: CompiledPattern } | null;
}

/** A text argument: 450 when missing, 13 for Null or an array, else converted to a String. */
function text(args: readonly Value[], i: number, env: VbaEnv): string {
	const v = args[i];
	if (v === undefined || !given(v)) throw new VbaRuntimeError(450);
	const s = scalar(v);
	if (s.vt === 1 || s.vt === 8192) throw new VbaRuntimeError(13);
	return toStr(s, env);
}

/** A Boolean property value: 13 for Null and for text that is not a Boolean or a number. */
function flag(v: Value, env: VbaEnv): boolean {
	const s = scalar(v);
	if (s.vt === 1) throw new VbaRuntimeError(13);
	return toBool(s, env);
}

function compiled(self: RegExpState): CompiledPattern {
	const key = `${self.ignoreCase ? 'i' : ''}${self.multiLine ? 'm' : ''}:${self.pattern}`;
	if (self.cache?.key !== key) {
		const c = compilePattern(self.pattern, {
			ignoreCase: self.ignoreCase,
			multiLine: self.multiLine,
		});
		// Compiling is work in proportion to the pattern, counted like any long operation.
		chargeWork(self.env, self.pattern.length);
		self.cache = { key, compiled: c };
	}
	return self.cache.compiled;
}

/** A flag property of the RegExp. */
const flagProperty = (name: 'global' | 'ignoreCase' | 'multiLine'): MemberDef<RegExpState> => ({
	get: (self) => vBool(self[name]),
	let(self, _args, value) {
		self[name] = flag(value, self.env);
	},
});

/** An index argument of Item: Let-coerced to Long, error 5 outside 0 to count - 1. */
function index(args: readonly Value[], count: number, env: VbaEnv): number {
	const v = args[0];
	if (v === undefined || !given(v)) throw new VbaRuntimeError(450);
	const i = toLng(scalar(v), env);
	if (i < 0 || i >= count) throw new VbaRuntimeError(5);
	return i;
}

interface SubMatchesState {
	readonly values: readonly Value[];
	readonly env: VbaEnv;
}

const makeSubMatches = hostClass<SubMatchesState>({
	name: 'SubMatches',
	defaultMember: 'Item',
	members: {
		Count: property((self) => vLng(self.values.length)),
		Item: {
			params: ['Index'],
			required: 1,
			get: (self, args) => self.values[index(args, self.values.length, self.env)] as Value,
			let: readOnly,
		},
	},
	enumerate: (self) => self.values,
});

interface MatchState {
	readonly data: MatchData;
	readonly env: VbaEnv;
	subMatches: VbaObject | null;
}

const makeMatch = hostClass<MatchState>({
	name: 'Match',
	defaultMember: 'Value',
	members: {
		FirstIndex: property((self) => vLng(self.data.index)),
		Length: property((self) => vLng(self.data.value.length)),
		SubMatches: property((self) => {
			self.subMatches ??= makeSubMatches({
				values: self.data.groups.map((g) => (g === undefined ? EMPTY : vStr(g))),
				env: self.env,
			});
			return vObj(self.subMatches);
		}),
		Value: property((self) => vStr(self.data.value)),
	},
});

interface CollectionState {
	readonly matches: readonly VbaObject[];
	readonly env: VbaEnv;
}

const makeMatchCollection = hostClass<CollectionState>({
	name: 'MatchCollection',
	defaultMember: 'Item',
	members: {
		Count: property((self) => vLng(self.matches.length)),
		Item: {
			params: ['Index'],
			required: 1,
			get: (self, args) => vObj(self.matches[index(args, self.matches.length, self.env)] ?? null),
			let: readOnly,
		},
	},
	enumerate: (self) => self.matches.map((m) => vObj(m)),
});

const makeRegExp = hostClass<RegExpState>({
	name: 'RegExp',
	members: {
		Execute: {
			params: ['sourceString'],
			required: 1,
			get(self, args) {
				const subject = text(args, 0, self.env);
				const found = findMatches(compiled(self), subject, self.global, self.env);
				const matches = found.map((data) => makeMatch({ data, env: self.env, subMatches: null }));
				return vObj(makeMatchCollection({ matches, env: self.env }));
			},
		},
		Global: flagProperty('global'),
		IgnoreCase: flagProperty('ignoreCase'),
		MultiLine: flagProperty('multiLine'),
		Pattern: {
			get: (self) => vStr(self.pattern),
			let(self, _args, value) {
				const s = scalar(value);
				if (s.vt === 1) throw new VbaRuntimeError(13);
				self.pattern = toStr(s, self.env);
			},
		},
		Replace: {
			params: ['sourceString', 'replaceVar'],
			required: 2,
			get(self, args) {
				const subject = text(args, 0, self.env);
				const by = text(args, 1, self.env);
				return vStr(replaceMatches(compiled(self), subject, by, self.global, self.env));
			},
		},
		Test: {
			params: ['sourceString'],
			required: 1,
			get: (self, args) => vBool(testPattern(compiled(self), text(args, 0, self.env), self.env)),
		},
	},
});

/** The object behind a new RegExp, for hosts that build their own. */
export const regExpObject = (env: VbaEnv): VbaObject =>
	makeRegExp({ env, pattern: '', global: false, ignoreCase: false, multiLine: false, cache: null });

/** `CreateObject("VBScript.RegExp")`. */
export const createRegExp = (session: VbaSession): VbaObject => regExpObject(session);
