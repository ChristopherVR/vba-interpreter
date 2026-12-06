// The case folding of VBScript.RegExp with IgnoreCase: which code units the engine treats as the
// same letter. It is an older casing table than JavaScript's (no Kelvin or Angstrom sign, no
// U+1E9E, none of the Latin letters Unicode added after 2.0, and U+0130 folds with "i" and "I"),
// so it is data rather than a rule. The table was measured from Excel through COM: for every BMP
// code unit, the characters a case-insensitive `[\uXXXX]` matches (704 code units fold to another).
//
// Each entry folds a code unit to the smallest member of its set (so ASCII letters fold to upper
// case and stay word characters). Encoding: space-separated runs `from.count.delta[.2]` in base 36:
// the code units from, from + stride, ... (count of them, stride 1 or 2) fold to themselves + delta.
const TABLE =
	'2p.q.-w 68.n.-w 6w.7.-w 75.o.-1.2 8g.1.-6f 8j.3.-1.2 8q.8.-1.2 97.n.-1.2 ag.1.-3d ai.3.-1.2 ' +
	'ar.2.-1.2 aw.1.-1 b0.1.-1 b6.1.-1 bd.1.-1 bl.3.-1.2 bs.1.-1 bx.1.-1 c0.1.-1 c4.2.-1.2 c9.1.-1 ' +
	'cd.1.-1 cl.1.-1 cm.1.-2 co.1.-1 cp.1.-2 cr.1.-1 cs.1.-2 cu.8.-1.2 db.9.-1.2 du.1.-1 dv.1.-2 ' +
	'dx.1.-1 e3.f.-1.2 gj.1.-5u gk.1.-5q gm.2.-5p go.2.-5m gr.1.-5n gw.1.-5p gz.1.-5r h4.1.-5t ' +
	'h5.1.-5v hb.1.-5v he.1.-5x hv.1.-62 i0.1.-62 i2.2.-61 ia.1.-63 q4.1.-12 q5.3.-11 q9.h.-w ' +
	'qr.9.-w r0.1.-1s r1.2.-1r rn.7.-1.2 ts.w.-w up.c.-28 v2.2.-28 v5.h.-1.2 wh.o.-1.2 xu.2.-1.2 ' +
	'y0.1.-1 y4.1.-1 y9.e.-1.2 z3.4.-1.2 zd.1.-1 129.12.-1c 3bk.12.-1c 5xd.23.-1.2 61t.19.-1.2 ' +
	'64o.8.-8 654.6.-8 65k.8.-8 660.8.-8 66g.6.-8 66x.4.-8.2 67c.8.-8 688.8.-8 68o.8.-8 694.8.-8 ' +
	'69k.2.-8 69m.2.-22 69o.1.-9 6a0.4.-2e 6a4.1.-9 6ag.2.-8 6ai.2.-2s 6aw.2.-8 6ay.2.-34 6b0.1.-7 ' +
	'6bc.2.-3k 6be.2.-3i 6bg.1.-9 6ls.g.-g 79s.q.-q 1ef5.q.-w';

let folds: Uint16Array | null = null;
let pairs: readonly (readonly [number, number])[] = [];

/** Decodes the table on first use: the fold of every code unit, and the units that change. */
function table(): Uint16Array {
	if (folds) return folds;
	const f = new Uint16Array(0x10000);
	for (let u = 0; u < 0x10000; u++) f[u] = u;
	const changed: (readonly [number, number])[] = [];
	for (const run of TABLE.split(' ')) {
		const [from, count, delta, stride] = run.split('.') as [string, string, string, string?];
		const start = parseInt(from, 36);
		const d = delta.startsWith('-') ? -parseInt(delta.slice(1), 36) : parseInt(delta, 36);
		const step = stride === '2' ? 2 : 1;
		for (let k = 0, n = parseInt(count, 36); k < n; k++) {
			const u = start + k * step;
			f[u] = u + d;
			changed.push([u, u + d]);
		}
	}
	pairs = changed;
	folds = f;
	return f;
}

/** The case fold of one UTF-16 code unit. */
export const foldUnit = (unit: number): number => table()[unit] as number;

/** A string with every code unit folded; the length and every index stay the same. */
export function foldText(s: string): string {
	const f = table();
	let out = '';
	let run = 0;
	for (let i = 0; i < s.length; i++) {
		const u = s.charCodeAt(i);
		const m = f[u] as number;
		if (m !== u) {
			out += s.slice(run, i) + String.fromCharCode(m);
			run = i + 1;
		}
	}
	return run === 0 ? s : out + s.slice(run);
}

/** Every code unit that folds to another one, with its fold, in code unit order. */
export function foldedUnits(): readonly (readonly [number, number])[] {
	table();
	return pairs;
}
