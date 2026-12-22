// Resolves declared types ([MS-VBAL] 5.2.3.1, 5.6.16.7): `As` clauses, type suffixes and DefType
// letters to `StaticType`s, against the project's classes, user-defined types and enums.
import type { ArrayBound, AsClause, NameRef, TypeRef } from '../lang/index';
import { defaultType } from './def-types';
import type { BoundModule } from './module';
import { libraryEnum, scriptingEnum } from './library/index';
import type { EnumSymbol, UdtSymbol } from './symbols';
import {
	OBJECT,
	SUFFIX_TYPES,
	VARIANT,
	scalarType,
	type ScalarTypeName,
	type StaticType,
} from './types';

/** The type names of the project: classes, user-defined types and enums by lower-case name. */
export class TypeIndex {
	readonly classes = new Map<string, BoundModule>();
	readonly udts = new Map<string, UdtSymbol[]>();
	readonly enums = new Map<string, EnumSymbol[]>();

	addModule(m: BoundModule): void {
		if (m.kind === 'class' || m.kind === 'form') this.classes.set(m.name.toLowerCase(), m);
	}

	addUdt(u: UdtSymbol): void {
		push(this.udts, u.name, u);
	}

	addEnum(e: EnumSymbol): void {
		push(this.enums, e.name, e);
	}

	/** A UDT visible from `from`: the qualifying module's, its own module's, then a Public one. */
	udt(name: string, from: BoundModule, owner?: string): UdtSymbol | undefined {
		return visible(this.udts.get(name.toLowerCase()), from, owner);
	}

	enum(name: string, from: BoundModule, owner?: string): EnumSymbol | undefined {
		return visible(this.enums.get(name.toLowerCase()), from, owner);
	}

	/** Whether two other modules make a type of this name Public, and `from` declares none. */
	isAmbiguous(name: string, from: BoundModule): boolean {
		const key = name.toLowerCase();
		const own = from.name.toLowerCase();
		const owners = new Set<string>();
		for (const list of [this.udts.get(key), this.enums.get(key)])
			for (const type of list ?? []) {
				const module = type.module.toLowerCase();
				if (module === own) return false;
				if (type.isPublic) owners.add(module);
			}
		return owners.size > 1;
	}
}

function push<T>(map: Map<string, T[]>, name: string, item: T): void {
	const key = name.toLowerCase();
	const list = map.get(key);
	if (list) list.push(item);
	else map.set(key, [item]);
}

function visible<T extends { module: string; isPublic: boolean }>(
	list: readonly T[] | undefined,
	from: BoundModule,
	owner?: string,
): T | undefined {
	if (!list) return undefined;
	const named = owner && list.find((s) => s.isPublic && s.module.toLowerCase() === owner);
	if (named) return named;
	return (
		list.find((s) => s.module.toLowerCase() === from.name.toLowerCase()) ??
		list.find((s) => s.isPublic)
	);
}

const BUILTIN_SCALARS = new Set<string>([
	'Boolean',
	'Byte',
	'Integer',
	'Long',
	'LongLong',
	'LongPtr',
	'Single',
	'Double',
	'Currency',
	'Decimal',
	'Date',
	'String',
]);

export class TypeResolver {
	/** The project references the Scripting library: its enumerations name types unqualified. */
	scripting = false;
	/** The project runs as 64-bit code, where a LongPtr is a LongLong and never a Long. */
	pointers64 = true;
	private readonly registered = new Map<string, string>();

	constructor(
		private readonly index: TypeIndex,
		names: Iterable<string> = [],
	) {
		for (const name of names) {
			if (this.registered.size >= 256 || name.length > 255)
				throw new RangeError(
					'Too many data structure types or a type name exceeding 255 characters',
				);
			if (!/^[\p{L}][\p{L}\p{N}_]*(?:\.[\p{L}][\p{L}\p{N}_]*)*$/u.test(name))
				throw new TypeError('Expected a data structure type name');
			const key = name.toLowerCase();
			if (this.registered.has(key)) throw new TypeError('Duplicate data structure type name');
			this.registered.set(key, name);
		}
	}

	/** Whether a user-defined type of this name is visible from a module. */
	hasRecord(name: string, from: BoundModule): boolean {
		return this.index.udt(name, from) !== undefined;
	}

	/** Option Compatible makes New optional only for constructible, named types. */
	autoNew(clause: AsClause | null, type: StaticType, module: BoundModule): boolean {
		if (clause?.isNew) return true;
		if (!clause || !module.ast.basicCompatible) return false;
		const element = type.kind === 'array' ? type.element : type;
		return (
			element.kind === 'object' &&
			(element.dataStruct !== undefined ||
				element.classModule !== null ||
				element.className?.toLowerCase() === 'collection')
		);
	}

	/** Whether an unqualified type name could be a Public type of either of two other modules. */
	isAmbiguous(type: TypeRef, from: BoundModule): boolean {
		return !type.builtin && type.parts.length === 1 && this.index.isAmbiguous(type.name, from);
	}

	/** The type a `TypeRef` names, seen from module `from`; undefined for an unknown UDT name. */
	named(type: TypeRef, from: BoundModule, fixedLength: AsClause['fixedLength'] = null): StaticType {
		if (type.builtin) {
			if (type.builtin === 'Variant' || type.builtin === 'Any') return VARIANT;
			if (type.builtin === 'Object') return OBJECT;
			return scalarType(type.builtin as ScalarTypeName, fixedLength);
		}
		const last = type.parts.at(-1)?.name ?? type.name;
		const qualifier = type.parts.length > 1 ? type.parts[0]?.name.toLowerCase() : undefined;
		// Only the exact qualified name selects a host factory. A miss must not
		// silently construct a project class or Collection with the same last part.
		if (from.basic) {
			const dataStruct = this.registered.get(type.name.toLowerCase());
			if (dataStruct && type.parts.every((p) => !p.name.includes('.') && p.suffix === null))
				return { kind: 'object', className: last, classModule: null, dataStruct };
			if (
				qualifier !== undefined &&
				!(
					qualifier === 'vba' &&
					type.parts.length === 2 &&
					(BUILTIN_SCALARS.has(last) || last.toLowerCase() === 'collection')
				)
			)
				return { kind: 'object', className: type.name, classModule: null };
		}
		if (qualifier === undefined || qualifier !== 'vba') {
			const owner = qualifier && type.parts.at(-2)?.name.toLowerCase();
			const udt = this.index.udt(last, from, owner);
			if (udt) return { kind: 'udt', udt };
			const e = this.index.enum(last, from, owner);
			if (e) return scalarType('Long', null, e.name);
			const cls = this.index.classes.get(last.toLowerCase());
			if (cls) return { kind: 'object', className: cls.name, classModule: cls.name };
		}
		if (qualifier === 'vba' && BUILTIN_SCALARS.has(last)) return scalarType(last as ScalarTypeName);
		// The library's enumerations are types stored as Long (`As VbMsgBoxResult`).
		const standard = qualifier === undefined || qualifier === 'vba' ? libraryEnum(last) : undefined;
		const enumeration =
			standard ??
			(qualifier === 'scripting' || (qualifier === undefined && this.scripting)
				? scriptingEnum(last)
				: undefined);
		if (enumeration) return scalarType('Long', null, enumeration);
		return {
			kind: 'object',
			className: last,
			classModule: null,
			...(qualifier === undefined ? {} : { qualifiedName: type.name }),
		};
	}

	/**
	 * The type of a declared name: its `As` clause, else its type suffix, else the module's
	 * DefType for its first letter, else Variant. `bounds` (non-null) makes it an array.
	 */
	declared(
		name: NameRef,
		asClause: AsClause | null,
		bounds: readonly ArrayBound[] | null,
		from: BoundModule,
		forceArray = false,
	): StaticType {
		let element: StaticType;
		if (asClause) element = this.named(asClause.type, from, asClause.fixedLength);
		else if (name.suffix) element = scalarType(SUFFIX_TYPES[name.suffix] ?? 'Double');
		else {
			element = defaultType(from, name.name);
		}
		if (bounds === null && !forceArray && !asClause?.isArray) return element;
		const rank = bounds && bounds.length > 0 ? bounds.length : null;
		return { kind: 'array', element, rank, fixed: rank !== null };
	}
}
