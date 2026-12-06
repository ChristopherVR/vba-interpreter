// Reference counting for objects with a `Class_Terminate` handler ([MS-VBAL] 5.2.4.3.2): VBA runs
// it when the last reference goes. The interpreter counts the references its own variables hold;
// an object stored where it cannot count (an array element, a Collection, a host object) is marked
// escaped and is never terminated early.
import type { Value } from '../../runtime/index';

export interface Counted {
	retain(): void;
	release(): void;
	escape(): void;
}

const COUNTED = Symbol('vba.counted');

/** Marks a class as reference counted. */
export const counted = <T extends Counted>(o: T): T => {
	(o as unknown as Record<symbol, boolean>)[COUNTED] = true;
	return o;
};

const asCounted = (v: Value): Counted | undefined =>
	v.vt === 9 && v.v !== null && (v.v as unknown as Record<symbol, boolean>)[COUNTED]
		? (v.v as unknown as Counted)
		: undefined;

export function retain(v: Value): void {
	asCounted(v)?.retain();
}

export function release(v: Value): void {
	asCounted(v)?.release();
}

/** The object is now held somewhere references are not counted. */
export function escape(v: Value): void {
	asCounted(v)?.escape();
}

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
