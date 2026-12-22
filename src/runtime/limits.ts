// Allocation limits. VBA source is untrusted: every path that allocates in proportion to a value
// the program computes (strings, arrays, collections) checks these, and raises the VBA error the
// real runtime raises when memory runs out (7 Out of memory, 14 Out of string space).
import { VbaRuntimeError } from './errors';

/**
 * Allocation and work limits. VBA source is untrusted: every path that allocates in proportion
 * to a value the program computes checks these, and raises the error VBA raises when memory runs
 * out (7 Out of memory, 14 Out of string space). Build one with {@link makeLimits}.
 */
export interface VbaLimits {
	/** Longest string, in UTF-16 code units. */
	readonly maxStringLength: number;
	/** Most elements in one array (all dimensions multiplied). */
	readonly maxArrayElements: number;
	/**
	 * Most elements one value may hold with those of its nested arrays and records, which bounds
	 * copying an array of arrays and creating a record of records. Each nested array and record
	 * counts a little more than its elements. Default: four times `maxArrayElements`.
	 */
	readonly maxNestedElements?: number;
	/** Most dimensions of an array (VBA allows 60). */
	readonly maxArrayRank: number;
	/** Most items in one Collection. */
	readonly maxCollectionItems: number;
	/** Call depth executors should allow before raising error 28 (a hint; executors enforce it). */
	readonly maxCallDepth: number;
	/** Most iterations a runtime search (Rate, IRR, Like backtracking) may take. */
	readonly maxIterations: number;
}

/** The default limits: 16 Mi code units per string, 4 Mi array elements, 1 Mi collection items. */
export const DEFAULT_LIMITS: VbaLimits = Object.freeze({
	maxStringLength: 16 * 1024 * 1024,
	maxArrayElements: 4 * 1024 * 1024,
	maxArrayRank: 60,
	maxCollectionItems: 1024 * 1024,
	maxCallDepth: 2_000,
	maxIterations: 10_000_000,
});

/** Limits built from {@link DEFAULT_LIMITS} with some values replaced. */
export const makeLimits = (overrides: Partial<VbaLimits>): VbaLimits =>
	Object.freeze({ ...DEFAULT_LIMITS, ...overrides });

/** Raises error 14 when a string of `length` code units would exceed the limit. */
export function checkStringLength(length: number, limits: VbaLimits = DEFAULT_LIMITS): void {
	if (length > limits.maxStringLength) throw new VbaRuntimeError(14);
}

/** Raises error 7 when a value of `count` elements, nested ones included, would exceed the limit. */
export function checkNestedSize(count: number, limits: VbaLimits = DEFAULT_LIMITS): void {
	const max = limits.maxNestedElements ?? 4 * limits.maxArrayElements;
	if (!(count <= max)) throw new VbaRuntimeError(7);
}

/** The longest `String * n` (the limit "Invalid length for fixed-length string" names). */
export const MAX_FIXED_STRING = 65_526;

/** Raises error 5 when `length` cannot be the length of a fixed-length String. */
export function checkFixedLength(length: number, limits: VbaLimits = DEFAULT_LIMITS): void {
	if (!Number.isInteger(length) || length < 1 || length > MAX_FIXED_STRING)
		throw new VbaRuntimeError(5);
	checkStringLength(length, limits);
}

/**
 * Raises error 7 when an array of `count` elements would exceed the limit, and error 9 when
 * `rank` dimensions would.
 */
export function checkArraySize(
	count: number,
	rank: number,
	limits: VbaLimits = DEFAULT_LIMITS,
): void {
	if (rank > limits.maxArrayRank) throw new VbaRuntimeError(9);
	if (!Number.isFinite(count) || count > limits.maxArrayElements) throw new VbaRuntimeError(7);
}
