// A session's cache of compiled Like patterns. Patterns in a loop are compiled once; the cache
// keeps only short patterns and a bounded number of them (least recently used first out), so a
// program that builds huge or endless distinct patterns cannot grow it.
import type { CompareMode } from './compare-mode';
import type { LikePattern } from './like-pattern';

/**
 * A session's cache of compiled Like patterns. Patterns in a loop are compiled once; only short
 * patterns are kept, and at most `maxEntries` of them (the least recently used goes first), so a
 * program that builds many distinct patterns cannot grow it without bound.
 */
export class LikePatternCache {
	private readonly entries = new Map<string, LikePattern>();

	/**
	 * @param maxEntries how many compiled patterns are kept.
	 * @param maxPatternLength longer patterns are compiled every time, never kept.
	 */
	constructor(
		readonly maxEntries = 256,
		readonly maxPatternLength = 256,
	) {}

	/** The number of compiled patterns held. */
	get size(): number {
		return this.entries.size;
	}

	/** The compiled pattern, built by `compile` on a miss. */
	lookup(pattern: string, compare: CompareMode, compile: () => LikePattern): LikePattern {
		if (pattern.length > this.maxPatternLength) return compile();
		const key = `${compare}${pattern}`;
		const hit = this.entries.get(key);
		if (hit) {
			this.entries.delete(key);
			this.entries.set(key, hit);
			return hit;
		}
		const compiled = compile();
		if (this.entries.size >= this.maxEntries) {
			const oldest = this.entries.keys().next();
			if (!oldest.done) this.entries.delete(oldest.value);
		}
		this.entries.set(key, compiled);
		return compiled;
	}

	/** Drops every compiled pattern. */
	clear(): void {
		this.entries.clear();
	}
}
