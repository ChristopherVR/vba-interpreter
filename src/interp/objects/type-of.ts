// `TypeOf x Is T` ([MS-VBAL] 5.6.9.9): a class of the project matches its instances and the
// classes that implement it; any other name matches a host object's `TypeName`.
import type { TypeRef } from '../../lang/index';
import { VbaRuntimeError, type Value } from '../../runtime/index';
import type { CompileContext } from '../compile/context';
import { ClassInstance } from './class-instance';
import { InterfaceView } from './interface-view';

export function typeOfTest(ctx: CompileContext, type: TypeRef): (v: Value) => boolean {
	const last = (type.parts.at(-1)?.name ?? type.name).toLowerCase();
	const qualified = type.parts.length > 1 ? (type.parts[0]?.name ?? '').toLowerCase() : null;
	const project =
		qualified === null || qualified === ctx.services.session.projectName.toLowerCase();
	const m = project ? ctx.program.module(type.parts.at(-1)?.name ?? type.name) : undefined;
	const cls = m && m.kind === 'class' ? m : undefined;
	return (v) => {
		if (v.vt !== 9) throw new VbaRuntimeError(424);
		const o = v.v;
		if (o === null) throw new VbaRuntimeError(91);
		if (last === 'object') return true;
		const instance =
			o instanceof ClassInstance ? o : o instanceof InterfaceView ? o.instance : null;
		if (instance)
			return (
				cls !== undefined && (instance.module === cls || instance.module.implements.includes(cls))
			);
		return o.typeName().toLowerCase() === last;
	};
}
