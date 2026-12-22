// `TypeOf x Is T` ([MS-VBAL] 5.6.9.9) through the runtime's `typeIs`: a class of the project
// matches its instances and the classes that implement it; any other name matches a host object's
// `TypeName`. A name qualified by another project never matches a class of this one.
import type { TypeRef } from '../../lang/index';
import { typeIs, type ClassFacts, type Value, type VbaObject } from '../../runtime/index';
import type { CompileContext } from '../compile/context';
import { ClassInstance } from './class-instance';
import { InterfaceView } from './interface-view';

const FACTS = new WeakMap<object, ClassFacts>();

/** The class facts of an interpreter object (an instance, or one seen through an interface). */
function classOf(o: VbaObject): ClassFacts | null {
	const instance = o instanceof ClassInstance ? o : o instanceof InterfaceView ? o.instance : null;
	if (!instance) return null;
	const m = instance.module;
	let facts = FACTS.get(m);
	if (!facts) {
		const implemented = m.implements.map((i) => i.name);
		if (m.kind === 'form') implemented.push('UserForm');
		facts = { name: m.name, implements: implemented };
		FACTS.set(m, facts);
	}
	return facts;
}

export function typeOfTest(ctx: CompileContext, type: TypeRef): (v: Value) => boolean {
	const name = type.parts.at(-1)?.name ?? type.name;
	const qualified = type.parts.length > 1 ? (type.parts[0]?.name ?? '').toLowerCase() : null;
	const foreign =
		qualified !== null && qualified !== ctx.services.session.projectName.toLowerCase();
	// `OtherLib.Class1` never names a class of this project: compare host objects only.
	const facts = foreign
		? (o: VbaObject) => (classOf(o) ? { name: '', implements: [] } : null)
		: classOf;
	return (v) => typeIs(v, name, facts);
}
