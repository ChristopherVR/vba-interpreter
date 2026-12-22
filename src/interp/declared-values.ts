// The values a program declares rather than computes at run time: constants, enum members and
// user-defined types, each worked out once (on first use) and kept for the program's life.
import {
	VT,
	VbaRuntimeError,
	defineUdt,
	letAs,
	scalar,
	toLng,
	vDbl,
	vLng,
	type UdtField,
	type UdtType,
	type Value,
	type VbaSession,
} from '../runtime/index';
import type {
	BoundModule,
	BoundProgram,
	ConstSymbol,
	EnumMemberSymbol,
	UdtFieldSymbol,
	UdtSymbol,
} from '../semantic/index';
import type { ArrayBound } from '../lang/index';
import { elementVt } from './compile/cells';
import { evaluateInOrder, type DeclaredName } from './declared-order';
import type { ModuleRuntime } from './module-runtime';

/** Record types nested deeper than this are refused (error 28). */
const MAX_UDT_DEPTH = 256;

export class DeclaredValues {
	private readonly constants = new Map<ConstSymbol, Value>();
	private readonly enums = new Map<EnumMemberSymbol, Value>();
	private readonly udts = new Map<UdtSymbol, UdtType>();
	/** The types being built, outermost first: each holds the next. */
	private readonly building = new Set<UdtSymbol>();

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
		return this.constants.get(c) ?? this.resolve(c);
	}

	enumValue(e: EnumMemberSymbol): Value {
		return this.enums.get(e) ?? this.resolve(e);
	}

	private known(s: DeclaredName): Value | undefined {
		return s.kind === 'const' ? this.constants.get(s) : this.enums.get(s);
	}

	/** Works out a declared name after everything it is computed from. */
	private resolve(root: DeclaredName): Value {
		evaluateInOrder(
			this.program,
			root,
			(s) => this.known(s) !== undefined,
			(s) => {
				if (s.kind === 'const') this.constants.set(s, this.evaluateConst(s));
				else this.enums.set(s, this.evaluateMember(s));
			},
		);
		const v = this.known(root);
		if (!v) throw new VbaRuntimeError(51);
		return v;
	}

	private evaluateConst(c: ConstSymbol): Value {
		const v = this.runtime(this.moduleOf(c.module)).consts.value(c.value);
		return c.type?.kind === 'scalar' ? letAs(c.type.vt, scalar(v), this.session) : v;
	}

	/** An Enum member is a Long: the one after 2147483647 raises Overflow. */
	private evaluateMember(e: EnumMemberSymbol): Value {
		const m = this.moduleOf(e.module);
		if (e.value) return vLng(this.runtime(m).consts.number(e.value));
		if (!e.previous) return vLng(0);
		return vLng(toLng(vDbl(toLng(this.enumValue(e.previous)) + 1)));
	}

	udtType(u: UdtSymbol): UdtType {
		let t = this.udts.get(u);
		if (t) return t;
		// A record that holds itself has no size: Out of stack space, before the stack overflows.
		if (this.building.has(u) || this.building.size >= MAX_UDT_DEPTH) throw new VbaRuntimeError(28);
		this.building.add(u);
		try {
			const rt = this.runtime(this.moduleOf(u.module));
			const fields = u.fields.map((f) => this.udtField(rt, f));
			t = defineUdt(u.name, fields, this.session);
		} finally {
			this.building.delete(u);
		}
		this.udts.set(u, t);
		return t;
	}

	/** The elements of one declared dimension (a reversed one is refused when it is created). */
	private extent(rt: ModuleRuntime, b: ArrayBound): number {
		const lo = b.lower ? rt.consts.number(b.lower) : rt.module.options.base;
		return Math.max(0, rt.consts.number(b.upper) - lo + 1);
	}

	private udtField(
		rt: ModuleRuntime,
		{ name, type, bounds, isNew = false }: UdtFieldSymbol,
	): UdtField {
		switch (type.kind) {
			case 'scalar':
				return type.fixedLength
					? { name, vt: type.vt, fixedLength: rt.consts.number(type.fixedLength) }
					: { name, vt: type.vt };
			case 'object':
				return {
					name,
					vt: VT.Object,
					cast: rt.cells.cast(type),
					...(isNew ? { create: rt.cells.creator(type) } : {}),
				};
			case 'udt':
				return { name, vt: VT.UserDefinedType, type: this.udtType(type.udt) };
			case 'array': {
				const options = { bounds, isNew, base: rt.module.options.base };
				const count = (bounds ?? []).reduce(
					(n, b) => n * this.extent(rt, b),
					bounds?.length ? 1 : 0,
				);
				const nested = type.element.kind === 'udt' ? this.udtType(type.element.udt) : undefined;
				return {
					name,
					vt: VT.Array,
					array: rt.cells.array(type.element, options, false),
					elementVt: elementVt(type.element),
					count,
					...(nested ? { type: nested } : {}),
				};
			}
			default:
				return { name, vt: VT.Variant };
		}
	}
}
