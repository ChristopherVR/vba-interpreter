// `TypeOf x Is T` ([MS-VBAL] 5.6.9.9), shared by the executors: a class of the project matches its
// instances and the classes that implement it; any other name matches a host object's TypeName.
import { VbaRuntimeError } from './errors';
import type { VbaObject } from './host';
import type { Value } from './value';

/** What an executor knows of one of its own class instances. */
export interface ClassFacts {
	readonly name: string;
	/** The interfaces the class implements (`Implements IShape`). */
	readonly implements: readonly string[];
}

/**
 * `TypeOf v Is name`: error 424 for a non-object, 91 for Nothing. Only the last part of a dotted
 * name (`Excel.Range`, `VBAProject.Class1`) is compared, case-insensitively; `Object` matches
 * every object. `classOf` answers for the executor's class instances (null for a host object).
 */
export function typeIs(
	v: Value,
	name: string,
	classOf?: (o: VbaObject) => ClassFacts | null,
): boolean {
	if (v.vt !== 9) throw new VbaRuntimeError(424);
	const o = v.v;
	if (o === null) throw new VbaRuntimeError(91);
	const want = (name.split('.').at(-1) ?? name).toLowerCase();
	if (want === 'object') return true;
	const facts = classOf?.(o) ?? null;
	if (facts)
		return (
			facts.name.toLowerCase() === want || facts.implements.some((i) => i.toLowerCase() === want)
		);
	return o.typeName().toLowerCase() === want;
}
