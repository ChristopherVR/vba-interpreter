// Where the program's objects come from: `New Class` (a class module's instance, after its
// Class_Initialize, or a Collection), the default instance of a class with VB_PredeclaredId, and
// the conversion of an object to what a variable of a class type holds (an interface view).
import {
	BUILTIN_OBJECTS,
	VbaRuntimeError,
	collectionObject,
	earlyBoundProgId,
	vObj,
	type Value,
} from '../../runtime/index';
import type { BoundModule, BoundProgram, StaticType } from '../../semantic/index';
import { andThen, type MaybeValue } from '../async';
import type { ModuleRuntime } from '../module-runtime';
import type { RunContext } from '../run-context';
import type { Services } from '../services';
import { ClassInstance, classInstanceOf } from './class-instance';
import { InterfaceView } from './interface-view';
import { defaultInterface } from './lifetime';

/** Classes of VBA's own library, by their `TypeName` in lower case. */
const VBA_CLASSES: ReadonlySet<string> = new Set(['collection', 'errobject']);

/** The Scripting library's classes without a ProgID; only the qualified name is certainly theirs. */
const SCRIPTING_CLASSES: ReadonlySet<string> = new Set([
	'drive',
	'drives',
	'file',
	'files',
	'folder',
	'folders',
	'textstream',
]);

/**
 * What a variable declared as a class of a built-in library takes: only objects of that class
 * (error 13), as `Set c = dict` fails for `c As Collection`. A class of the project is never one.
 */
function libraryClass(type: StaticType): ((v: Value) => Value) | undefined {
	if (type.kind !== 'object' || type.className === null || type.dataStruct) return undefined;
	const name = type.className.toLowerCase();
	const qualified = (type.qualifiedName ?? name).toLowerCase();
	const vba = VBA_CLASSES.has(name) && (qualified === name || qualified === `vba.${name}`);
	const scripting = SCRIPTING_CLASSES.has(name) && qualified === `scripting.${name}`;
	if (!vba && !scripting && earlyBoundProgId(qualified) === undefined) return undefined;
	return (v) => {
		if (v.vt !== 9 || v.v === null) return v;
		const actual = v.v.typeName().toLowerCase();
		// Office names a RegExp object after its interface (IRegExp2).
		if (actual !== name && !(name === 'regexp' && /^iregexp2?$/.test(actual)))
			throw new VbaRuntimeError(13);
		return v;
	};
}

export class ObjectFactory {
	/** The default instances made so far, by class module (End and Reset drop them). */
	private readonly defaults = new Map<BoundModule, Value>();

	constructor(
		private readonly services: Services,
		private readonly runtime: (m: BoundModule) => ModuleRuntime,
	) {}

	private get program(): BoundProgram {
		return this.services.program;
	}

	/** Forgets the default instances (End and Reset); no Class_Terminate runs. */
	reset(): void {
		this.defaults.clear();
	}

	createObject(type: StaticType, run: RunContext): MaybeValue {
		if (type.kind !== 'object') throw new VbaRuntimeError(429);
		if (type.dataStruct) return this.services.host.dataStructs.create(type.dataStruct, run);
		const cls = type.classModule ? this.program.module(type.classModule) : undefined;
		if (cls?.perInstance) return this.instantiate(cls, run);
		if ((type.className ?? '').toLowerCase().replace(/^vba\./, '') === 'collection')
			return vObj(collectionObject(this.services.session));
		// `New ADODB.Connection`: a class the platform registered, else a built-in one.
		const session = this.services.session;
		const name = type.qualifiedName ?? type.className ?? '';
		const early = earlyBoundProgId(name);
		const make =
			session.objectFactories.get(name.toLowerCase()) ??
			(early ? (session.objectFactories.get(early) ?? BUILTIN_OBJECTS.get(early)) : undefined);
		if (make) return vObj(make(session));
		throw new VbaRuntimeError(
			429,
			`ActiveX component can't create object (${type.className ?? 'Object'})`,
		);
	}

	private instantiate(
		m: BoundModule,
		run: RunContext,
		made?: (o: ClassInstance) => void,
	): MaybeValue {
		const instance = new ClassInstance(m, this.services);
		instance.vars.push(...this.runtime(m).variables(instance));
		run.queue(instance);
		made?.(instance);
		if (m.kind === 'form')
			return andThen(this.services.formInstances.initialize(instance, run), () => vObj(instance));
		const init = m.groups.get('class_initialize')?.method;
		const value = vObj(instance);
		if (!init) return value;
		return andThen(this.services.invoke(init, [], [], instance, run), () => value);
	}

	defaultInstance(m: BoundModule, run: RunContext): MaybeValue {
		const known = this.defaults.get(m);
		if (known) return known;
		// Known before its initializer runs, which may name it.
		const made = (o: ClassInstance): void => {
			this.defaults.set(m, vObj(o));
			// Unload lets a form's default instance go; a class's lives as long as the program.
			if (m.kind === 'form') o.retain();
			else o.escape();
		};
		const failed = (e: unknown): never => {
			this.defaults.delete(m);
			throw e;
		};
		try {
			const v = this.instantiate(m, run, made);
			return v instanceof Promise ? v.catch(failed) : v;
		} catch (e) {
			return failed(e);
		}
	}

	/** Lets a form's default instance go; the next use of the form's name makes a new one. */
	dropDefault(o: ClassInstance): void {
		const known = this.defaults.get(o.module);
		if (known?.vt !== 9 || known.v !== o) return;
		this.defaults.delete(o.module);
		o.release();
	}

	castObject(type: StaticType): (v: Value) => Value {
		if (type.kind !== 'object' || !type.classModule) return libraryClass(type) ?? defaultInterface;
		const target = this.program.module(type.classModule);
		if (!target) return defaultInterface;
		return (v) => {
			if (v.vt !== 9 || v.v === null) return v;
			const o = v.v;
			const instance = classInstanceOf(v);
			if (!instance) throw new VbaRuntimeError(13);
			if (instance.module === target) return o === instance ? v : vObj(instance);
			if (!instance.module.implements.includes(target)) throw new VbaRuntimeError(13);
			if (o instanceof InterfaceView && o.iface === target) return v;
			return vObj(new InterfaceView(instance, target));
		};
	}
}
