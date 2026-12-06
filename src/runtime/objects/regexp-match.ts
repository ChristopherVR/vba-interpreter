// Running a compiled VBScript pattern: the matches Execute returns, Test, and Replace with its
// $ references. Empty matches step on by one code unit, as in VBScript (Excel: "a*" on "baaac"
// matches "", "aaa", "" and ""; a surrogate pair is two steps).
import { chargeWork, type VbaEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import { checkStringLength } from '../limits';
import { foldText } from './regexp-fold';
import type { CompiledPattern } from './regexp-translate';

/** One match: its text, its 0-based position, and its groups (undefined: did not take part). */
export interface MatchData {
	readonly value: string;
	readonly index: number;
	readonly groups: readonly (string | undefined)[];
}

/** The text a compiled pattern runs on: the subject, folded for IgnoreCase. */
const prepared = (c: CompiledPattern, subject: string, env: VbaEnv): string => {
	chargeWork(env, subject.length);
	return c.folded ? foldText(subject) : subject;
};

/** One match from `from` on, read back from the original subject. */
function matchAt(
	c: CompiledPattern,
	text: string,
	subject: string,
	from: number,
): MatchData | null {
	c.regex.lastIndex = from;
	const m = c.regex.exec(text);
	if (!m) return null;
	const spans = m.indices as RegExpIndicesArray;
	const groups: (string | undefined)[] = [];
	for (let g = 1; g <= c.groups; g++) {
		const span = spans[g];
		groups.push(span ? subject.slice(span[0], span[1]) : undefined);
	}
	return { value: subject.slice(m.index, m.index + m[0].length), index: m.index, groups };
}

/** `Test`: whether the pattern matches anywhere. */
export function testPattern(c: CompiledPattern, subject: string, env: VbaEnv): boolean {
	return matchAt(c, prepared(c, subject, env), subject, 0) !== null;
}

/** `Execute`: the first match, or every match with Global. Error 7 past the collection limit. */
export function findMatches(
	c: CompiledPattern,
	subject: string,
	global: boolean,
	env: VbaEnv,
): MatchData[] {
	const text = prepared(c, subject, env);
	const out: MatchData[] = [];
	for (let from = 0; from <= text.length;) {
		const m = matchAt(c, text, subject, from);
		if (!m) break;
		if (out.length >= env.limits.maxCollectionItems) throw new VbaRuntimeError(7);
		out.push(m);
		if (!global) break;
		from = m.index + Math.max(m.value.length, 1);
	}
	chargeWork(env, out.length);
	return out;
}

/**
 * The replacement text for one match: $& the match, $` the text before it, $' the text after,
 * $$ a "$", $1 to $99 a group (two digits when that group exists, else one, else the text as
 * it is: "$3" with two groups stays "$3"), "" for a group that did not take part.
 */
export function substitute(replacement: string, m: MatchData, subject: string): string {
	let out = '';
	for (let i = 0; i < replacement.length; i++) {
		const c = replacement[i] as string;
		const next = replacement[i + 1];
		if (c !== '$' || next === undefined) {
			out += c;
			continue;
		}
		if (next === '$') out += '$';
		else if (next === '&') out += m.value;
		else if (next === '`') out += subject.slice(0, m.index);
		else if (next === "'") out += subject.slice(m.index + m.value.length);
		else {
			const n = group(replacement, i + 1, m.groups.length);
			if (!n) {
				out += c;
				continue;
			}
			out += m.groups[n.index - 1] ?? '';
			i += n.digits;
			continue;
		}
		i++;
	}
	return out;
}

/** The group a "$" reference at `at` names: two digits when that group exists, else one. */
function group(s: string, at: number, count: number): { index: number; digits: number } | null {
	const d1 = s.charCodeAt(at) - 48;
	if (d1 < 0 || d1 > 9) return null;
	const d2 = s.charCodeAt(at + 1) - 48;
	if (d2 >= 0 && d2 <= 9) {
		const two = d1 * 10 + d2;
		if (two >= 1 && two <= count) return { index: two, digits: 2 };
	}
	return d1 >= 1 && d1 <= count ? { index: d1, digits: 1 } : null;
}

/** `Replace`: the subject with the first match, or every match with Global, replaced. */
export function replaceMatches(
	c: CompiledPattern,
	subject: string,
	replacement: string,
	global: boolean,
	env: VbaEnv,
): string {
	const parts: string[] = [];
	let length = 0;
	let last = 0;
	for (const m of findMatches(c, subject, global, env)) {
		const piece = subject.slice(last, m.index) + substitute(replacement, m, subject);
		length += piece.length;
		checkStringLength(length, env.limits);
		parts.push(piece);
		last = m.index + m.value.length;
	}
	parts.push(subject.slice(last));
	checkStringLength(length + subject.length - last, env.limits);
	return parts.join('');
}
