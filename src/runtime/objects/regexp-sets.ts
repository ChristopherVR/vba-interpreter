// The sets of code units a compiled RegExp matches one unit against (a class, `.`, \w, a
// character with IgnoreCase). A set is a short sorted list of ranges when it has few, else one bit
// per code unit; both kinds are Uint32Arrays, told apart by length, so the engine reads one type.
// The sets of one pattern are shared: a pattern of a million dots builds one set, not a million.
// A bitmap takes 8 KiB, so one pattern may hold at most MAX_BITMAPS distinct ones (4 MiB); past
// that compiling raises error 7 (Out of memory), as a pattern past its length limit does.
import { VbaRuntimeError } from '../errors';
import { complement, rangeSet, withFolds, type Range } from './regexp-charset';

/**
 * The code units a set matches, negation already applied: either `[lo, hi, lo, hi, ...]`, sorted,
 * or a bitmap of {@link BITMAP} words.
 */
export type UnitSet = Uint32Array;

/** The length of a bitmap set: 65,536 bits. */
const BITMAP = 2048;
/** Sets with more ranges than this are bitmaps: a list stays quick to scan. */
const MAX_LIST = 16;
/** The most distinct bitmap sets one compiled pattern may hold: 4 MiB. */
export const MAX_BITMAPS = 512;

export const inSet = (set: UnitSet, unit: number): boolean => {
	if (set.length === BITMAP) return ((set[unit >>> 5]! >>> (unit & 31)) & 1) === 1;
	for (let i = 0; i < set.length; i += 2) {
		if (unit < set[i]!) return false;
		if (unit <= set[i + 1]!) return true;
	}
	return false;
};

/** The set of merged, sorted `ranges`, filled a word at a time where it can. */
function build(ranges: readonly Range[]): UnitSet {
	if (ranges.length <= MAX_LIST) return Uint32Array.from(ranges.flat());
	const bits = new Uint32Array(BITMAP);
	for (const [lo, hi] of ranges) {
		let u = lo;
		while (u <= hi) {
			if ((u & 31) === 0 && u + 31 <= hi) {
				bits[u >>> 5] = 0xffffffff;
				u += 32;
			} else {
				bits[u >>> 5]! |= 1 << (u & 31);
				u++;
			}
		}
	}
	return bits;
}

/** The sets of one pattern, each built once however often the pattern repeats it. */
export class SetTable {
	private readonly sets = new Map<string, UnitSet>();
	private bitmaps = 0;

	constructor(private readonly fold: boolean) {}

	/** The units of `ranges` (or every other unit, `negated`), with their folds for IgnoreCase. */
	of(ranges: readonly Range[], negated: boolean): UnitSet {
		const key = `${negated ? '^' : ''}${ranges.join(';')}`;
		let set = this.sets.get(key);
		if (!set) {
			const sorted = rangeSet(ranges);
			const units = this.fold ? rangeSet(withFolds(sorted)) : sorted;
			const members = negated ? complement(units) : units;
			if (members.length > MAX_LIST && ++this.bitmaps > MAX_BITMAPS) throw new VbaRuntimeError(7);
			set = build(members);
			this.sets.set(key, set);
		}
		return set;
	}
}
