import type { Span } from './span';

/** The kinds of problem the front end reports. */
export type VbaDiagnosticCode =
	| 'invalid-character'
	| 'unterminated-string'
	| 'unterminated-identifier'
	| 'invalid-number'
	| 'overflow'
	| 'invalid-date'
	| 'too-many-line-continuations'
	| 'line-too-long'
	| 'identifier-too-long'
	| 'too-many-arguments'
	| 'expected'
	| 'unexpected'
	| 'block-mismatch'
	| 'invalid-outside-procedure'
	| 'invalid-inside-procedure'
	| 'conditional-compilation'
	| 'too-complex'
	| 'invalid-header'
	| 'too-many-diagnostics';

/** A problem found in the source, with where it is. The front end never throws for these. */
export interface VbaDiagnostic {
	/** What kind of problem it is. */
	readonly code: VbaDiagnosticCode;
	/** A human-readable description. */
	readonly message: string;
	/** An error stops the module from running; a warning does not. */
	readonly severity: 'error' | 'warning';
	/** The source the problem covers. Empty for something missing. */
	readonly span: Span;
}

/** Collects diagnostics up to a cap, so hostile input cannot grow the list without bound. */
export class DiagnosticBag {
	readonly items: VbaDiagnostic[] = [];
	#dropped = 0;
	#lastDropped: Span | undefined;
	constructor(private readonly max: number) {}

	add(
		code: VbaDiagnosticCode,
		message: string,
		span: Span,
		severity: 'error' | 'warning' = 'error',
	) {
		if (this.items.length < this.max) this.items.push({ code, message, severity, span });
		else {
			this.#dropped++;
			this.#lastDropped = span;
		}
	}

	/** The diagnostics, with a final note when some were dropped. */
	finish(): VbaDiagnostic[] {
		if (this.#dropped > 0 && this.#lastDropped)
			return [
				...this.items,
				{
					code: 'too-many-diagnostics',
					message: `${this.#dropped} more problems were not reported`,
					severity: 'error',
					span: this.#lastDropped,
				},
			];
		return this.items;
	}
}
