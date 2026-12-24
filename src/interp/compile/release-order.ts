// The order in which the objects a call made end with its statement (conformance case
// temporaries_until_statement_end).
import type { Ref, Value } from '../../runtime/index';
import type { Frame } from '../frame';
import { TempCell } from '../storage';

/** The objects a statement made go in order of these ranks, then as they were made. */
export const RECEIVER = 0;
export const AFTER_ARGUMENTS = 2;

/** The arguments of a call on an object go with it. */
export function rankArguments(f: Frame, refs: readonly (Ref | null)[]): void {
	if (f.run.terminations.size === 0) return;
	for (const a of refs) if (a instanceof TempCell) f.rank(a.value, RECEIVER);
}

/** The values an argument list made itself. */
export const temporaries = (refs: readonly (Ref | null)[]): Value[] =>
	refs.flatMap((r) => (r instanceof TempCell ? [r.value] : []));
