// Compares the declared signatures of procedures that must match: a handler and its event, an
// implementation and its interface, the procedures of one property.
import type { StaticType } from '../types';

/** A parameter as far as a signature goes. */
export interface SignatureParam {
	readonly type: StaticType;
	readonly passing: 'ByRef' | 'ByVal';
}

/** `Object`, a class of the project or a Collection: certainly an object, never a host's Enum. */
export function isKnownObject(type: StaticType): boolean {
	return (
		type.kind === 'object' &&
		(type.className === null ||
			type.classModule !== null ||
			type.className.toLowerCase() === 'collection')
	);
}

const LONG_LIKE = new Set(['Long', 'LongLong', 'LongPtr']);

/**
 * Whether two declared types are certainly not the same. A type name the project does not declare
 * may be a class or an Enum of the host, and an Enum is stored as a Long, so those pass.
 */
export function certainlyDiffer(a: StaticType, b: StaticType): boolean {
	if (a.kind === 'object' && !isKnownObject(a)) return false;
	if (b.kind === 'object' && !isKnownObject(b)) return false;
	if (a.kind !== b.kind) return true;
	if (a.kind === 'array' && b.kind === 'array') return certainlyDiffer(a.element, b.element);
	if (a.kind === 'udt' && b.kind === 'udt') return a.udt !== b.udt;
	if (a.kind === 'object' && b.kind === 'object')
		return a.className?.toLowerCase() !== b.className?.toLowerCase();
	if (a.kind === 'scalar' && b.kind === 'scalar')
		return a.name !== b.name && !(LONG_LIKE.has(a.name) && LONG_LIKE.has(b.name));
	return false;
}

/** Whether two parameter lists certainly do not match: their number, types and passing. */
export function parametersDiffer(
	expected: readonly SignatureParam[],
	actual: readonly SignatureParam[],
	/** The value of a Property Let or Set, last in the list: it is always taken ByVal. */
	hasValue = false,
): boolean {
	if (expected.length !== actual.length) return true;
	return expected.some((e, i) => {
		const a = actual[i] as SignatureParam;
		const isValue = hasValue && i === expected.length - 1;
		return (!isValue && e.passing !== a.passing) || certainlyDiffer(e.type, a.type);
	});
}
