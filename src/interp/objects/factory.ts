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

/**
 * What a variable declared as a class of a built-in library takes: only objects of that class
 * (error 13), as `Set c = dict` fails for `c As Collection`. A class of the project is never one.
 */
function libraryClass(type: StaticType): ((v: Value) => Value) | undefined {
	if (type.kind !== 'object' || type.className === null || type.dataStruct) return undefined;
	const name = type.className.toLowerCase();
	const collection =
		name === 'collection' && /^(vba\.)?collection$/i.test(type.qualifiedName ?? name);
	if (!collection && earlyBoundProgId(type.qualifiedName ?? name) !== 'scripting.dictionary')
		return undefined;
	return (v) => {
		if (v.vt !== 9 || v.v === null) return v;
		if (v.v.typeName().toLowerCase() !== name) throw new VbaRuntimeError(13);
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
		if (cls && cls.kind === 'class') return this.instantiate(cls, run);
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

	private instantiate(m: BoundModule, run: RunContext): MaybeValue {
		const instance = new ClassInstance(m, this.services);
		instance.vars.push(...this.runtime(m).variables(instance));
		run.queue(instance);
		const init = m.groups.get('class_initialize')?.method;
		const value = vObj(instance);
		if (!init) return value;
		return andThen(this.services.invoke(init, [], [], instance, run), () => value);
	}

	defaultInstance(m: BoundModule, run: RunContext): MaybeValue {
		const known = this.defaults.get(m);
		if (known) return known;
		return andThen(this.instantiate(m, run), (v) => {
			classInstanceOf(v)?.escape();
			this.defaults.set(m, v);
			return v;
		});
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
			if (instance.module === target) return vObj(instance);
			if (!instance.module.implements.includes(target)) throw new VbaRuntimeError(13);
			if (o instanceof InterfaceView && o.iface === target) return v;
			return vObj(new InterfaceView(instance, target));
		};
	}
}
