// The host objects of `VbaProgramOptions` as executors look them up: by lower-case name (VBA names
// are case-insensitive), own entries only.
import type { VbaObject } from '../runtime/index';

/** `options.globals` / `options.documentObjects` keyed by lower-cased name. */
export function normalizeDocumentObjects(
	r: Readonly<Record<string, VbaObject>> | undefined,
): ReadonlyMap<string, VbaObject> {
	const out = new Map<string, VbaObject>();
	if (r) for (const k of Object.keys(r)) out.set(k.toLowerCase(), r[k] as VbaObject);
	return out;
}
