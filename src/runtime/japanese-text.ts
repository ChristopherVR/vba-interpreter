// Width, script and case conversion for StrConv with East Asian LCIDs.
import type { DbcsTable } from './dbcs';
import { pollWork, type VbaEnv } from './env';
import { checkStringLength } from './limits';
import { lowerUnit, upperUnit } from './text-case';

const FULL_KANA =
	'。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン゛゜';

const NARROW_SYMBOLS = '¢£¬¯¦¥₩';

function wide(unit: number): number {
	if (unit === 0x20) return 0x3000;
	if ((unit >= 0xa2 && unit <= 0xaf) || unit === 0x20a9) {
		const index = NARROW_SYMBOLS.indexOf(String.fromCharCode(unit));
		if (index !== -1) return 0xffe0 + index;
	}
	if (unit >= 0x21 && unit <= 0x7e && unit !== 0x5c) return unit + 0xfee0;
	if (unit >= 0xff61 && unit <= 0xff9f) return FULL_KANA.charCodeAt(unit - 0xff61);
	return unit;
}

function narrow(unit: number): number {
	if (unit === 0x3000) return 0x20;
	if (unit >= 0xff01 && unit <= 0xff5e && unit !== 0xff3c) return unit - 0xfee0;
	if (unit >= 0xffe0 && unit <= 0xffe6) return NARROW_SYMBOLS.charCodeAt(unit - 0xffe0);
	if (unit === 0x2018 || unit === 0x2019) return 0x27;
	if (unit === 0x201c || unit === 0x201d) return 0x22;
	if (unit >= 0x3000 && unit <= 0x30ff) {
		const pos = FULL_KANA.indexOf(String.fromCharCode(unit));
		if (pos >= 0) return 0xff61 + pos;
	}
	return unit;
}

// Only compose a kana base and its adjacent dakuten or handakuten.
// Normalising the entire string could also change unrelated characters.
const voiced = new Map<number, number>();
const split = new Map<number, [number, number]>();
for (let base = 0x3041; base <= 0x30fe; base++) {
	for (const mark of [0x309b, 0x309c]) {
		const pair = String.fromCharCode(base, mark - 2).normalize('NFC');
		if (pair.length !== 1) continue;
		const unit = pair.charCodeAt(0);
		voiced.set(base * 2 + mark - 0x309b, unit);
		if (base >= 0x30a1) split.set(unit, [narrow(base), narrow(mark)]);
	}
}

function script(unit: number, mode: number): number {
	if (mode & 16 && ((unit >= 0x3041 && unit <= 0x3096) || unit === 0x309d || unit === 0x309e))
		return unit + 0x60;
	if (mode & 32 && ((unit >= 0x30a1 && unit <= 0x30f6) || unit === 0x30fd || unit === 0x30fe))
		return unit - 0x60;
	return unit;
}

export function eastAsianText(text: string, mode: number, page: DbcsTable, env: VbaEnv): string {
	// Excel maps both the input and output through the LCID's ANSI page.
	const fit = (unit: number) => page.decode[page.encode[unit]!]!;
	const casing = mode & 3;
	let start = true;
	let result = '';
	function emit(unit: number): void {
		checkStringLength(result.length + 1, env.limits);
		result += String.fromCharCode(fit(unit));
	}
	for (let i = 0; i < text.length; i++) {
		if ((i & 4095) < 2) pollWork(env);
		let unit = fit(text.charCodeAt(i));
		if (casing === 1 || (casing === 3 && start)) unit = upperUnit(unit);
		else if (casing !== 0) unit = lowerUnit(unit);
		start = unit === 0 || unit === 0x20 || unit === 0x3000 || (unit >= 9 && unit <= 13);
		if (mode & 4) {
			unit = wide(unit);
			if (page.page === 949 && unit >= 0x3131 && unit <= 0x314e && i + 1 < text.length) {
				const vowel = fit(text.charCodeAt(i + 1));
				// Windows composes an initial and a following vowel, leaving
				// compatibility consonants following the syllable separate.
				if (vowel >= 0x314f && vowel <= 0x3163) {
					const syllable = String.fromCharCode(unit, vowel).normalize('NFKC');
					if (syllable.length === 1) {
						unit = syllable.charCodeAt(0);
						i++;
					}
				}
			}

			if (i + 1 < text.length && unit >= 0x3041 && unit <= 0x30fe) {
				const mark = wide(fit(text.charCodeAt(i + 1)));
				if (mark === 0x309b || mark === 0x309c) {
					const composed = voiced.get(unit * 2 + mark - 0x309b);
					if (composed !== undefined) {
						unit = composed;
						i++;
					}
				}
			}
		}
		if (mode & 4 && (unit === 0x309b || unit === 0x309c)) unit -= 2;
		unit = script(unit, mode);
		if (mode & 8) {
			const parts = split.get(unit);
			if (parts) {
				emit(parts[0]);
				emit(parts[1]);
				continue;
			}
			unit = narrow(unit);
		}
		emit(unit);
	}
	return result;
}
