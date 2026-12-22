// `UserForms`: the instances of form modules that are loaded, in the order they were, counted
// from 0. `Add` makes an instance from the name of a form module.
import {
	EMPTY,
	VbaRuntimeError,
	noMember,
	toLng,
	toStr,
	vInt,
	vObj,
	type Value,
	type VbaObject,
} from '../runtime/index';
import type { MaybeValue } from './async';
import type { ClassInstance } from './objects/class-instance';
import type { Services } from './services';

export class LoadedForms implements VbaObject {
	private readonly forms = new Set<ClassInstance>();

	constructor(private readonly services: Services) {}

	/** Records whether a form is loaded. */
	mark(form: ClassInstance, loaded: boolean): void {
		if (loaded) this.forms.add(form);
		else this.forms.delete(form);
	}

	clear(): void {
		this.forms.clear();
	}

	typeName(): string {
		return 'UserForms';
	}

	get(name: string, args: readonly Value[]): MaybeValue {
		switch (name.toLowerCase()) {
			case 'count':
				return vInt(this.forms.size);
			case '':
			case 'item':
				return this.item(args);
			case 'add':
				return this.add(args);
			default:
				return noMember(name);
		}
	}

	call(name: string, args: readonly Value[]): MaybeValue {
		return this.get(name, args);
	}

	let(name: string): void {
		noMember(name);
	}

	set(name: string): void {
		noMember(name);
	}

	enumerate(): Iterable<Value> {
		return [...this.forms].map((form) => vObj(form));
	}

	private item(args: readonly Value[]): Value {
		if (args.length !== 1) throw new VbaRuntimeError(450);
		const index = toLng(args[0] as Value, this.services.session);
		const form = [...this.forms][index];
		if (!form) throw new VbaRuntimeError(9);
		return vObj(form);
	}

	private add(args: readonly Value[]): MaybeValue {
		if (args.length !== 1) throw new VbaRuntimeError(450);
		const name = toStr(args[0] as Value, this.services.session);
		const module = this.services.program.module(name.toLowerCase());
		if (module?.kind !== 'form') throw new VbaRuntimeError(424);
		return this.services.enter(
			(run) =>
				this.services.createObject(
					{ kind: 'object', className: module.name, classModule: module.name },
					run,
				),
			EMPTY,
		);
	}
}
