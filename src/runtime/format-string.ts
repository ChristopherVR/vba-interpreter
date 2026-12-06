// Custom string formats: @ (a character or a space), & (a character or nothing), < (lower case),
// > (upper case), ! (fill placeholders from the left). By default placeholders fill from the
// right; characters beyond the placeholders follow the formatted text.
import type { FmtChar } from './format-tokens';

export function renderString(text: string, chars: readonly FmtChar[]): string {
	let fromLeft = false;
	let source = text;
	for (const ch of chars) {
		if (ch.lit) continue;
		if (ch.c === '<') source = source.toLowerCase();
		else if (ch.c === '>') source = source.toUpperCase();
		else if (ch.c === '!') fromLeft = true;
	}
	const slots = chars.filter((ch) => !ch.lit && (ch.c === '@' || ch.c === '&')).length;
	let fill: (string | undefined)[];
	let extra = '';
	const letters = [...source];
	if (letters.length <= slots) {
		const blanks: undefined[] = Array.from({ length: slots - letters.length });
		fill = fromLeft ? [...letters, ...blanks] : [...blanks, ...letters];
	} else if (fromLeft) {
		fill = letters.slice(letters.length - slots);
	} else {
		fill = letters.slice(0, slots);
		extra = letters.slice(slots).join('');
	}
	let out = '';
	let k = 0;
	for (const ch of chars) {
		if (ch.lit) out += ch.c;
		else if (ch.c === '@' || ch.c === '&') {
			const c = fill[k++];
			out += c ?? (ch.c === '@' ? ' ' : '');
		} else if (!'<>!'.includes(ch.c)) out += ch.c;
	}
	return slots === 0 ? out + source : out + extra;
}
