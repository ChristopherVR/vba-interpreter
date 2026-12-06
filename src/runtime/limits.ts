// Allocation limits. VBA source is untrusted: every path that allocates in proportion to a value
// the program computes (strings, arrays, collections) checks these, and raises the VBA error the
// real runtime raises when memory runs out (7 Out of memory, 14 Out of string space).
import { VbaRuntimeError } from './errors';

export interface VbaLimits {
	/** Longest string, in UTF-16 code units. */
	readonly maxStringLength: number;
	/** Most elements in one array (all dimensions multiplied). */
	readonly maxArrayElements: number;
	/** Most dimensions of an array (VBA allows 60). */
	readonly maxArrayRank: number;
	/** Most items in one Collection. */
	readonly maxCollectionItems: number;
	/** Call depth executors should allow before raising error 28 (a hint; executors enforce it). */
	readonly maxCallDepth: number;
	/** Most iterations a runtime search (Rate, IRR, Like backtracking) may take. */
	readonly maxIterations: number;
}

export const DEFAULT_LIMITS: VbaLimits = Object.freeze({
	maxStringLength: 16 * 1024 * 1024,
	maxArrayElements: 4 * 1024 * 1024,
	maxArrayRank: 60,
	maxCollectionItems: 1024 * 1024,
	maxCallDepth: 2_000,
	maxIterations: 10_000_000,
});

export const makeLimits = (overrides: Partial<VbaLimits>): VbaLimits =>
	Object.freeze({ ...DEFAULT_LIMITS, ...overrides });

/** Raises error 14 when a string of `length` code units would exceed the limit. */
export function checkStringLength(length: number, limits: VbaLimits = DEFAULT_LIMITS): void {
	if (length > limits.maxStringLength) throw new VbaRuntimeError(14);
}

/** Raises error 7 when an array of `count` elements or `rank` dimensions would exceed the limit. */
export function checkArraySize(
	count: number,
	rank: number,
	limits: VbaLimits = DEFAULT_LIMITS,
): void {
	if (rank > limits.maxArrayRank) throw new VbaRuntimeError(9);
	if (!Number.isFinite(count) || count > limits.maxArrayElements) throw new VbaRuntimeError(7);
}
