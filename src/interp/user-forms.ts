// Only host-selected document modules participate. Resolving a form, one of
// its public variables or a procedure in its module must all use the same state.
import { EMPTY, type VbaObject } from '../runtime/index';
import type { BoundProcedure, BoundProgram, ParamSymbol, VariableSymbol } from '../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from './async';
import type { Frame } from './frame';
import type { RunContext } from './run-context';
import type { HostScope } from './services';

type Action<T> = (f: Frame) => MaybePromise<T>;

interface Form {
	readonly host: VbaObject;
	readonly handler: BoundProcedure;
	started: boolean;
}

export class UserForms {
	private readonly modules = new Map<string, Form>();
	private readonly aliases = new Map<VbaObject, Form | null>();

	constructor(
		program: BoundProgram,
		host: HostScope,
		private readonly invoke: (p: BoundProcedure, run: RunContext) => MaybeValue,
	) {
		for (const name of host.lazyUserForms) {
			const key = name.toLowerCase();
			const m = program.module(key);
			const object = host.documentObjects.get(key);
			const handler = m?.handler('UserForm', 'Initialize');
			if (m?.kind !== 'document' || !object || !handler || this.modules.has(key)) continue;
			const form = { host: object, handler, started: false };
			this.modules.set(key, form);
			// A global may expose this same form under a second name. Never guess
			// when several documents share a host object.
			this.aliases.set(object, this.aliases.has(object) ? null : form);
		}
	}

	reset(): void {
		for (const form of this.modules.values()) form.started = false;
	}

	/** An explicit Initialize event counts as the first use too. */
	procedure(p: BoundProcedure, run: RunContext, call: () => MaybeValue): MaybeValue {
		const form = this.modules.get(p.module.name.toLowerCase());
		if (!form || !this.eligible(form)) return call();
		const initialized = this.initialize(form, run);
		return p === form.handler ? initialized : andThen(initialized, call);
	}

	/** Wrap only accesses to selected forms. No host calls occur during compilation. */
	use<T>(key: string | VbaObject, action: Action<T>): Action<T> {
		const form =
			typeof key === 'string' ? this.modules.get(key.toLowerCase()) : this.aliases.get(key);
		if (!form) return action;
		return (f) => {
			if (form.started || !this.eligible(form)) return action(f);
			return andThen(this.initialize(form, f.run), () => action(f));
		};
	}

	variable<T>(symbol: VariableSymbol | ParamSymbol, action: Action<T>): Action<T> {
		return symbol.kind === 'variable' && symbol.scope === 'module'
			? this.use(symbol.module, action)
			: action;
	}

	private eligible(form: Form): boolean {
		return form.started || form.host.typeName().toLowerCase() === 'userform';
	}

	private initialize(form: Form, run: RunContext): MaybeValue {
		if (form.started) return EMPTY;
		// Mark before invoking so Me, self-references, callbacks and cycles between
		// forms can use the instance while its initializer is still on the stack.
		form.started = true;
		const fail = (error: unknown): never => {
			form.started = false;
			throw error;
		};
		try {
			const result = this.invoke(form.handler, run);
			return result instanceof Promise ? result.catch(fail) : result;
		} catch (error) {
			return fail(error);
		}
	}
}
