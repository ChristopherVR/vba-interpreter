// The values a program declares rather than computes at run time: constants, enum members and
// user-defined types, each worked out once (on first use) and kept for the program's life.
import {
	VT,
	VbaRuntimeError,
	defineUdt,
	letAs,
	scalar,
	toLng,
	vLng,
	type UdtField,
	type UdtType,
	type Value,
	type VbaSession,
	type VbaArray,
} from '../runtime/index';
import type {
	BoundModule,
	BoundProgram,
	ConstSymbol,
	EnumMemberSymbol,
	StaticType,
	UdtSymbol,
} from '../semantic/index';
import type { ArrayBound } from '../lang/index';
import type { ModuleRuntime } from './module-runtime';

export class DeclaredValues {
	private readonly constants = new Map<ConstSymbol, Value>();
	private readonly enums = new Map<EnumMemberSymbol, Value>();
	private readonly udts = new Map<UdtSymbol, UdtType>();

	constructor(
		private readonly program: BoundProgram,
		private readonly session: VbaSession,
		private readonly runtime: (m: BoundModule) => ModuleRuntime,
	) {}

	private moduleOf(name: string): BoundModule {
		const m = this.program.module(name);
		if (!m) throw new VbaRuntimeError(51);
		return m;
	}

	constValue(c: ConstSymbol): Value {
		let v = this.constants.get(c);
		if (!v) {
			v = this.runtime(this.moduleOf(c.module)).consts.value(c.value);
			if (c.type?.kind === 'scalar') v = letAs(c.type.vt, scalar(v), this.session);
			this.constants.set(c, v);
		}
		return v;
	}

	enumValue(e: EnumMemberSymbol): Value {
		let v = this.enums.get(e);
		if (!v) {
			const m = this.moduleOf(e.module);
			if (e.value) v = vLng(this.runtime(m).consts.number(e.value));
			else if (e.previous) v = vLng(toLng(this.enumValue(e.previous)) + 1);
			else v = vLng(0);
			this.enums.set(e, v);
		}
		return v;
	}

	udtType(u: UdtSymbol): UdtType {
		let t = this.udts.get(u);
		if (t) return t;
		const rt = this.runtime(this.moduleOf(u.module));
		const fields: UdtField[] = u.fields.map((f) => this.udtField(rt, f.name, f.type, f.bounds));
		t = defineUdt(u.name, fields);
		this.udts.set(u, t);
		return t;
	}

	private udtField(
		rt: ModuleRuntime,
		name: string,
		type: StaticType,
		bounds: readonly ArrayBound[] | null,
	): UdtField {
		switch (type.kind) {
			case 'scalar':
				return type.fixedLength
					? { name, vt: type.vt, fixedLength: rt.consts.number(type.fixedLength) }
					: { name, vt: type.vt };
			case 'object':
				return { name, vt: VT.Object, cast: rt.cells.cast(type) };
			case 'udt':
				return { name, vt: VT.UserDefinedType, type: this.udtType(type.udt) };
			case 'array': {
				const make = rt.cells.make(type, { bounds, isNew: false, base: rt.module.options.base });
				return { name, vt: VT.Array, array: () => (make().get() as { v: VbaArray }).v };
			}
			default:
				return { name, vt: VT.Variant };
		}
	}
}
