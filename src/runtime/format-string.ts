// Custom string formats: @ (a character or a space), & (a character or nothing), < (lower case),
// > (upper case), ! (fill placeholders from the left). By default placeholders fill from the
// right; characters beyond the placeholders follow the formatted text. Text is counted in UTF-16
// code units, as VBA does (Format(emoji, "@@@") has one leading space), and case changes map one
// code unit at a time (Format("straße", ">") is "STRAßE").
import type { FmtChar } from './format-tokens';
import { checkStringLength, type VbaLimits } from './limits';
import { toLower, toUpper } from './text-case';

export function renderString(text: string, chars: readonly FmtChar[], limits?: VbaLimits): string {
	let fromLeft = false;
	let source = text;
	for (const ch of chars) {
		if (ch.lit) continue;
		if (ch.c === '<') source = toLower(source);
		else if (ch.c === '>') source = toUpper(source);
		else if (ch.c === '!') fromLeft = true;
	}
	const slots = chars.filter((ch) => !ch.lit && (ch.c === '@' || ch.c === '&')).length;
	checkStringLength(Math.max(slots, source.length), limits);
	let fill: (string | undefined)[];
	let extra = '';
	const letters = source.split('');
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
		checkStringLength(out.length, limits);
	}
	return slots === 0 ? out + source : out + extra;
}
