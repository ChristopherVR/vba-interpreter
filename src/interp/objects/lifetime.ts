// Interface views and the default interface of an object. Reference counting itself is the
// runtime's (runtime/lifetime.ts), shared by both executors.
import type { Value } from '../../runtime/index';
export { counted, escape, isHeld, release, retain, type Counted } from '../../runtime/index';

/** Marks an interface view; its value is the instance it views. */
export const VIEW = Symbol('vba.view');

/**
 * The object as a Variant or `As Object` variable holds it: an interface view becomes the
 * instance's default interface ([MS-VBAL] 5.3.1.3), anything else is unchanged.
 */
export function defaultInterface(v: Value): Value {
	if (v.vt !== 9 || v.v === null) return v;
	const instance = (v.v as unknown as Record<symbol, unknown>)[VIEW];
	return instance ? { vt: 9, v: instance as NonNullable<typeof v.v> } : v;
}
