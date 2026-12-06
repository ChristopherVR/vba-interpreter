// The Like operator ([MS-VBAL] 5.6.9.6): ? * # [list] [!list] [a-z]. Matching walks the pattern
// once, keeping the set of string positions each prefix can reach, so the work is bounded by
// pattern length times string length (no exponential backtracking), and capped by the limits.
import { scalar, toStr } from './coerce';
import { textCompare } from './compare';
import { VbaAbort, VbaRuntimeError } from './errors';
import { DEFAULT_LIMITS, type VbaLimits } from './limits';
import { EN_US, type VbaLocale } from './locale';
import { NULL, vBool, type Value } from './value';

type Element =
	| { kind: 'char'; c: string }
	| { kind: 'any' }
	| { kind: 'digit' }
	| { kind: 'star' }
	| { kind: 'list'; negate: boolean; chars: string[]; ranges: [string, string][]; empty: boolean };

interface Pattern {
	elements: Element[];
	/** The index of the first malformed element, if any. */
	invalidAt: number | undefined;
}

const cache = new Map<string, Pattern>();

/** Splits a pattern into elements, stopping at the first malformed one. */
function compile(pattern: string, text: boolean, loc: VbaLocale): Pattern {
	const key = `${text ? 't' : 'b'}${loc.tag}\u0000${pattern}`;
	const hit = cache.get(key);
	if (hit) return hit;
	const elements: Element[] = [];
	let invalidAt: number | undefined;
	const chars = [...pattern];
	for (let i = 0; i < chars.length; i++) {
		const c = chars[i] as string;
		if (c === '?') elements.push({ kind: 'any' });
		else if (c === '#') elements.push({ kind: 'digit' });
		else if (c === '*') {
			if (elements.at(-1)?.kind !== 'star') elements.push({ kind: 'star' });
		} else if (c === '[') {
			const close = chars.indexOf(']', i + 1);
			if (close < 0) {
				invalidAt = elements.length;
				break;
			}
			const body = chars.slice(i + 1, close);
			const list = parseList(body, text, loc);
			if (!list) {
				invalidAt = elements.length;
				break;
			}
			elements.push(list);
			i = close;
		} else elements.push({ kind: 'char', c });
	}
	const compiled = { elements, invalidAt };
	if (cache.size > 256) cache.clear();
	cache.set(key, compiled);
	return compiled;
}

function parseList(body: string[], text: boolean, loc: VbaLocale): Element | undefined {
	if (body.length === 0) return { kind: 'list', negate: false, chars: [], ranges: [], empty: true };
	let i = 0;
	let negate = false;
	if (body[0] === '!' && body.length > 1) {
		negate = true;
		i = 1;
	}
	const chars: string[] = [];
	const ranges: [string, string][] = [];
	if (body[i] === '-') {
		chars.push('-');
		i++;
	}
	while (i < body.length) {
		const c = body[i] as string;
		if (c === '-') {
			if (i === body.length - 1) {
				chars.push('-');
				break;
			}
			return undefined;
		}
		if (body[i + 1] === '-' && i + 2 < body.length) {
			const end = body[i + 2] as string;
			if (end === '-') return undefined;
			if (order(end, c, text, loc) < 0) throw new VbaRuntimeError(93);
			ranges.push([c, end]);
			i += 3;
		} else {
			chars.push(c);
			i++;
		}
	}
	return { kind: 'list', negate, chars, ranges, empty: false };
}

function order(a: string, b: string, text: boolean, loc: VbaLocale): number {
	if (!text) return a < b ? -1 : a > b ? 1 : 0;
	return textCompare(a, b, loc);
}

const same = (a: string, b: string, text: boolean, loc: VbaLocale): boolean =>
	a === b || (text && (a.toLowerCase() === b.toLowerCase() || textCompare(a, b, loc) === 0));

function matchOne(e: Element, ch: string, text: boolean, loc: VbaLocale): boolean {
	switch (e.kind) {
		case 'char':
			return same(e.c, ch, text, loc);
		case 'any':
			return true;
		case 'digit':
			return ch >= '0' && ch <= '9';
		case 'list': {
			const hit =
				e.chars.some((c) => same(c, ch, text, loc)) ||
				e.ranges.some(([lo, hi]) => order(ch, lo, text, loc) >= 0 && order(ch, hi, text, loc) <= 0);
			return e.negate ? !hit : hit;
		}
		default:
			return false;
	}
}

/** Tests `source Like pattern` as JS strings. `text` is Option Compare Text. */
export function likeMatch(
	source: string,
	pattern: string,
	text = false,
	loc: VbaLocale = EN_US,
	limits: VbaLimits = DEFAULT_LIMITS,
): boolean {
	const { elements, invalidAt } = compile(pattern, text, loc);
	const s = [...source];
	let reach = new Uint8Array(s.length + 1);
	reach[0] = 1;
	let work = 0;
	for (let i = 0; i < elements.length; i++) {
		const e = elements[i] as Element;
		if (e.kind === 'star' && invalidAt !== undefined) throw new VbaRuntimeError(93);
		const next = new Uint8Array(s.length + 1);
		let any = false;
		for (let p = 0; p <= s.length; p++) {
			if (++work > limits.maxIterations) throw new VbaAbort('limit', 'Like pattern work limit');
			if (e.kind === 'star') {
				if (reach[p] || (p > 0 && next[p - 1])) {
					next[p] = 1;
					any = true;
				}
			} else if (reach[p]) {
				if (e.kind === 'list' && e.empty) {
					next[p] = 1;
					any = true;
				} else if (p < s.length && matchOne(e, s[p] as string, text, loc)) {
					next[p + 1] = 1;
					any = true;
				}
			}
		}
		if (!any) return false;
		reach = next;
	}
	if (invalidAt !== undefined) {
		// The malformed element is reached: with the source used up the result is already False.
		if (reach.some((r, p) => r === 1 && p < s.length)) throw new VbaRuntimeError(93);
		return false;
	}
	return reach[s.length] === 1;
}

/** `a Like b`: Null when either operand is Null. */
export function like(
	a: Value,
	b: Value,
	text = false,
	loc: VbaLocale = EN_US,
	limits?: VbaLimits,
): Value {
	a = scalar(a);
	b = scalar(b);
	if (a.vt === 1 || b.vt === 1) return NULL;
	return vBool(likeMatch(toStr(a, loc), toStr(b, loc), text, loc, limits));
}
