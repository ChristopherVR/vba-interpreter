/**
 * Bounds on what the front end accepts. VBA source is untrusted input: every resource the lexer
 * and parser use grows with one of these, and going over a hard limit throws
 * {@link VbaLangLimitError} instead of using unbounded time, memory or stack.
 */
export interface VbaLangLimits {
	/** Longest source accepted, in UTF-16 code units (hard limit). */
	readonly maxSourceLength: number;
	/** Most tokens one source may produce (hard limit). */
	readonly maxTokens: number;
	/**
	 * Deepest nesting of blocks and expressions together: each block, parenthesis, unary operator,
	 * operator of a chain (`a & b & c` counts 2) and `.member`/`(args)` link counts one. Deeper
	 * code is reported as "Expression too complex" and skipped to the end of its statement, so the
	 * parser's stack stays bounded, and so does the depth of every tree it returns (executors may
	 * walk it recursively).
	 */
	readonly maxNestingDepth: number;
	/**
	 * Line continuations allowed in one logical line before a diagnostic. VBA itself refuses more
	 * than 24 ("Too many line continuations"); the code still parses.
	 */
	readonly maxLineContinuations: number;
	/** Most diagnostics kept; the rest are counted in one final diagnostic. */
	readonly maxDiagnostics: number;
}

/**
 * The limits used for every field a caller leaves out: 4 MiB of source, a million tokens, a
 * nesting depth of 256, 24 line continuations and 1000 diagnostics.
 */
export const DEFAULT_VBA_LANG_LIMITS: VbaLangLimits = Object.freeze({
	maxSourceLength: 4 * 1024 * 1024,
	maxTokens: 1_000_000,
	maxNestingDepth: 256,
	maxLineContinuations: 24,
	maxDiagnostics: 1000,
});

/** Merges caller overrides over the defaults, ignoring values that are not positive integers. */
export function resolveLimits(overrides?: Partial<VbaLangLimits>): VbaLangLimits {
	if (!overrides) return DEFAULT_VBA_LANG_LIMITS;
	const pick = (key: keyof VbaLangLimits): number => {
		const value = overrides[key];
		return typeof value === 'number' && Number.isInteger(value) && value > 0
			? value
			: DEFAULT_VBA_LANG_LIMITS[key];
	};
	return {
		maxSourceLength: pick('maxSourceLength'),
		maxTokens: pick('maxTokens'),
		maxNestingDepth: pick('maxNestingDepth'),
		maxLineContinuations: pick('maxLineContinuations'),
		maxDiagnostics: pick('maxDiagnostics'),
	};
}

/** Thrown when a source exceeds a hard limit of {@link VbaLangLimits}. */
export class VbaLangLimitError extends Error {
	/** The limit that was exceeded. */
	readonly limit: 'maxSourceLength' | 'maxTokens';
	/** The source length, or for `maxTokens` the token count reached (one over the limit). */
	readonly value: number;
	constructor(limit: 'maxSourceLength' | 'maxTokens', value: number, max: number) {
		super(
			limit === 'maxSourceLength'
				? `VBA source is ${value} characters long, over the limit of ${max}`
				: `VBA source produces more than ${max} tokens`,
		);
		this.name = 'VbaLangLimitError';
		this.limit = limit;
		this.value = value;
	}
}
