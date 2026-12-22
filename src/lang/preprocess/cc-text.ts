// Text in conditional compilation expressions: `Like`, and the comparison every directive uses.
// "Expressions in a conditional-compiler directive are always evaluated with Option Compare Text"
// (#If...Then...#Else directive), so letter case never counts. The source is untrusted, and one
// `#Const A = A & A` line doubles a string, so length and matching work are bounded.

/** Longest string a directive may build; a source line cannot spell one this long. */
export const MAX_CONDITIONAL_TEXT = 16_384;

/** Characters matched by all `Like` operators of one module. */
export const MAX_LIKE_WORK = 4_000_000;

/** A string as Option Compare Text sees it. */
export const foldText = (text: string): string => text.toLowerCase();

/** One element of a pattern: a test of one character, or `*`. */
type Element = ((c: string) => boolean) | '*';

/** The inside of `[...]`, or null when it is malformed. */
function charList(body: string): ((c: string) => boolean) | null {
	const negate = body.length > 1 && body.startsWith('!');
	const ranges: [string, string][] = [];
	for (let i = negate ? 1 : 0; i < body.length; i++) {
		const from = body.charAt(i);
		if (body[i + 1] === '-' && i + 2 < body.length) {
			const to = body.charAt(i + 2);
			if (to < from) return null;
			ranges.push([from, to]);
			i += 2;
		} else ranges.push([from, from]);
	}
	return (c) => ranges.some(([from, to]) => c >= from && c <= to) !== negate;
}

/** The elements of a folded pattern, or null when a list is malformed. */
function elements(pattern: string): Element[] | null {
	const out: Element[] = [];
	for (let i = 0; i < pattern.length; i++) {
		const c = pattern.charAt(i);
		if (c === '*') {
			if (out.at(-1) !== '*') out.push('*');
		} else if (c === '?') out.push(() => true);
		else if (c === '#') out.push((x) => x >= '0' && x <= '9');
		else if (c === '[') {
			const close = pattern.indexOf(']', i + 1);
			const list = close < 0 ? null : charList(pattern.slice(i + 1, close));
			if (!list) return null;
			// `[]` stands for no character at all.
			if (close > i + 1) out.push(list);
			i = close;
		} else out.push((x) => x === c);
	}
	return out;
}

/** The matching work a module may still do. */
export interface LikeBudget {
	left: number;
}

/**
 * `text Like pattern`: null for a malformed pattern, undefined when the budget is used up. Only
 * the last `*` is ever retried, so the work is at most pattern length times text length.
 */
export function likeText(
	text: string,
	pattern: string,
	budget: LikeBudget,
): boolean | null | undefined {
	budget.left -= text.length + pattern.length;
	if (budget.left < 0) return undefined;
	const source = foldText(text);
	const parts = elements(foldText(pattern));
	if (!parts) return null;
	let at = 0;
	let part = 0;
	let star = -1;
	let retry = 0;
	while (at < source.length) {
		if (--budget.left < 0) return undefined;
		const test = parts[part];
		if (test === '*') {
			star = part++;
			retry = at;
		} else if (test?.(source.charAt(at))) {
			at++;
			part++;
		} else if (star >= 0) {
			part = star + 1;
			at = ++retry;
		} else return false;
	}
	while (parts[part] === '*') part++;
	return part === parts.length;
}
