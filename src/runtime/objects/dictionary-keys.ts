// Key identity of Scripting.Dictionary, as Excel shows it through COM (conformance cases dict_*):
//
// - Numbers of every subtype (Integer, Long, Double, Currency, Decimal, Date, Byte, Boolean) are
//   one key when their values are equal: 1, 1&, 1#, CCur(1) and True = -1 all collide, a Date
//   equals its serial. A Single equals a Double, Currency or Decimal when both round to the same
//   Single (0.1 and CSng(0.1) are one key); otherwise values compare exactly (16777217 is not
//   CSng(16777216), and 0.1 is not CDbl(CSng(0.1))).
// - A String never equals a number ("1" and 1 are two keys). Empty equals "" and every numeric
//   zero, plus any one-byte String (Len = 0). The newest such match wins.
// - Binary comparisons include a final unmatched byte. HashVal, text and database
//   comparisons only see complete code units, even for a one-byte key.
// - Null equals only Null, an Error value only the same Error, Nothing only Nothing, and an object
//   only itself (its identity, never its default member). Arrays raise error 5.
// - CompareMode 1 (text) and any mode from 3 up compare strings without case, with the Windows
//   casing table VBA's LCase uses (lowerUnit), and read ß, æ, œ and þ as ss, ae, oe and th; width,
//   kana, accents and hyphens still count. Mode 2 (database) folds case only.
//
// HashVal (the bucket a key goes to, 0 to 1200) is reproduced from the same observations: strings
// hash their folded code units (h = h * 17 + unit, 32-bit, then modulo 1201), numbers the bits of
// their Single value modulo 1201 (0 for zero and from 1E7 up), Error values their HRESULT as a
// Single, Empty, Null and Nothing 0. The table itself is not needed for lookups: keys are filed
// in a Map by the identity above.
import { toDbl } from '../coerce';
import { chargeWork, type VbaEnv } from '../env';
import { VbaRuntimeError } from '../errors';
import { checkStringLength } from '../limits';
import { lowerUnit } from '../text-case';
import type { Value, VStr } from '../value';

/** The slot of the Empty key. */
export const EMPTY_SLOT = 'E';
/** The slot of the zero-length string key under every compare mode. */
export const EMPTY_TEXT_SLOT = 's:';
/** The slot of the numeric zero key. */
export const ZERO_SLOT = 'n:0';

/** How a number key compares with other numbers outside its exact value. */
export type NumberKind = 'single' | 'float' | 'exact';

/** Where a key is filed, and what a number key needs for the Single comparison. */
export interface KeyInfo {
	/** Equal keys share the slot (a string, or the object itself for an object key). */
	readonly slot: unknown;
	readonly singleByte?: true;
	/** For a number: its value and kind. */
	readonly num?: { readonly value: number; readonly kind: NumberKind };
}

const EXPANSIONS: ReadonlyMap<number, string> = new Map([
	[0xdf, 'ss'],
	[0xe6, 'ae'],
	[0x153, 'oe'],
	[0xfe, 'th'],
]);

/** A string key as its compare mode sees it: unchanged in binary mode, else case-folded. */
export function keyText(s: string, mode: number): string {
	if (mode === 0) return s;
	let out = '';
	for (let i = 0; i < s.length; i++) {
		const u = lowerUnit(s.charCodeAt(i));
		const expanded = mode === 2 ? undefined : EXPANSIONS.get(u);
		out += expanded ?? String.fromCharCode(u);
	}
	return out;
}

const NUMBER_KINDS: Readonly<Record<number, NumberKind>> = {
	2: 'exact',
	3: 'exact',
	4: 'single',
	5: 'float',
	6: 'float',
	7: 'exact',
	11: 'exact',
	14: 'float',
	17: 'exact',
	20: 'exact',
};

/** Error 5 for a key that cannot be one (an array, a user-defined type). */
function badKey(): never {
	throw new VbaRuntimeError(5);
}

/** An Empty key also matches strings with no complete characters and numeric zero. */
export function matchesEmpty(info: KeyInfo): boolean {
	return info.slot === ZERO_SLOT || info.slot === EMPTY_TEXT_SLOT || info.singleByte === true;
}

function checkTextKey(key: VStr, env: VbaEnv): void {
	const length = key.v.length + (key.tailByte === undefined ? 0 : 1);
	checkStringLength(length, env.limits);
	chargeWork(env, length);
}

/** Files a key: its slot, and for a number its value. */
export function keyInfo(key: Value, mode: number, env: VbaEnv): KeyInfo {
	switch (key.vt) {
		case 0:
			return { slot: EMPTY_SLOT };
		case 1:
			return { slot: 'Z' };
		case 8:
			checkTextKey(key, env);
			if (mode === 0 && key.tailByte !== undefined) {
				const slot = `b:${key.tailByte}:${key.v}`;
				return key.v === '' ? { slot, singleByte: true } : { slot };
			}
			return { slot: `s:${keyText(key.v, mode)}` };
		case 9:
			return { slot: key.v === null ? 'N' : (key.v.identity?.() ?? key.v) };
		case 10:
			return { slot: `e:${key.v}` };
		case 36:
		case 8192:
			return badKey();
		default: {
			const kind = NUMBER_KINDS[key.vt];
			if (!kind) return badKey();
			const value = toDbl(key, env);
			return { slot: `n:${String(value)}`, num: { value, kind } };
		}
	}
}

/** The float32 value a Single comparison uses. */
export const singleOf = (x: number): number => Math.fround(x);

const bits = new DataView(new ArrayBuffer(4));

/** The bits of a number's Single value, modulo 1201. */
function singleHash(x: number): number {
	bits.setFloat32(0, x);
	return bits.getUint32(0) % 1201;
}

/** `HashVal` of a string as the compare mode files it. */
export function hashText(s: string, mode: number): number {
	const t = keyText(s, mode);
	let h = 0;
	for (let i = 0; i < t.length; i++) h = (Math.imul(h, 17) + t.charCodeAt(i)) >>> 0;
	return h % 1201;
}

/** `HashVal` of a number: 0 for zero and for magnitudes from 1E7 up. */
export function hashNumber(x: number): number {
	const f = Math.fround(x);
	if (f === 0 || !(Math.abs(f) < 1e7)) return 0;
	return singleHash(f);
}

/** The HRESULT of an Error value (CVErr(5) is 0x800A0005). */
const errorCode = (code: number): number =>
	code >= 0 && code <= 0xffff ? 0x800a0000 | code | 0 : code;

/**
 * `HashVal(key)`: the bucket Excel's dictionary files a key in. `objectHash` numbers an object
 * key (Office derives it from the object's address, which a program cannot rely on).
 */
export function hashKey(
	key: Value,
	mode: number,
	env: VbaEnv,
	objectHash: (o: object) => number,
): number {
	switch (key.vt) {
		case 0:
		case 1:
			return 0;
		case 8:
			checkTextKey(key, env);
			return hashText(key.v, mode);
		case 9:
			return key.v === null ? 0 : objectHash(key.v) % 1201;
		case 10:
			return singleHash(errorCode(key.v));
		case 36:
		case 8192:
			return badKey();
		default:
			if (!NUMBER_KINDS[key.vt]) return badKey();
			return hashNumber(toDbl(key, env));
	}
}
