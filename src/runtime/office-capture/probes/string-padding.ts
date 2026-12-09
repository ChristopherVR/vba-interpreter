import { ascW, len, string, stringS } from '../../strings';
import { EMPTY, FALSE, NULL, TRUE, vLng, vStr, type Value } from '../../value';
import { CAPTURE_ENV as E, type Probe } from '../probe';

const rows: Probe[] = [];
const p = (id: string, vba: string, run: () => Value): void => {
	rows.push({ id, vba, run });
};
const s = vStr;
const n = vLng;

for (const character of [
	-32769, -32768, -1025, -512, -257, -256, -255, -129, -128, -1, 0, 128, 255, 256, 32767, 32768,
	2147483647,
])
	p(`chr.${character}`, `AscW(String(1, ${character}))`, () =>
		ascW(string(n(1), n(character), E), E),
	);

p('null_count', 'String(Null, "x")', () => string(NULL, s('x'), E));
p('null_char', 'String(0, Null)', () => string(n(0), NULL, E));
p('null_both', 'String(Null, Null)', () => string(NULL, NULL, E));
p('null_count_typed', 'String$(Null, "x")', () => stringS(NULL, s('x'), E));
p('null_char_typed', 'String$(0, Null)', () => stringS(n(0), NULL, E));
p('neg_count_null_char', 'String(-1, Null)', () => string(n(-1), NULL, E));
p('neg_count_null_char_typed', 'String$(-1, Null)', () => stringS(n(-1), NULL, E));
p('empty_count', 'Len(String(Empty, "x"))', () => len(string(EMPTY, s('x'), E), E));
p('neg_count', 'String(-1, "x")', () => string(n(-1), s('x'), E));
p('neg_count_empty_char', 'String(-1, "")', () => string(n(-1), s(''), E));
p('zero_count_empty_char', 'String(0, "")', () => string(n(0), s(''), E));
p('false_char', 'AscW(String(1, False))', () => ascW(string(n(1), FALSE, E), E));
p('true_char', 'AscW(String(1, True))', () => ascW(string(n(1), TRUE, E), E));

export const probes: readonly Probe[] = rows;
