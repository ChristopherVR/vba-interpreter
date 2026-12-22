// Only host-selected document modules participate. Resolving a form, one of
// its public variables or a procedure in its module must all use the same state.
import {
	EMPTY,
	VbaRuntimeError,
	vInt,
	type Ref,
	type Value,
	type VbaObject,
} from '../runtime/index';
import type {
	BoundModule,
	BoundProcedure,
	BoundProgram,
	ParamSymbol,
	VariableSymbol,
} from '../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from './async';
import { formOf } from './form-instances';
import type { Frame } from './frame';
import type { RunContext } from './run-context';
import type { HostScope } from './services';
import { ScalarCell } from './storage';
import { objectOf } from './objects/members';

type Action<T> = (f: Frame) => MaybePromise<T>;

interface Form {
	readonly host: VbaObject;
	readonly module: BoundModule;
	readonly handler: BoundProcedure | null;
	state: 'idle' | 'loading' | 'loaded' | 'closing';
}

export class UserForms {
	private readonly modules = new Map<string, Form>();
	private readonly aliases = new Map<VbaObject, Form | null>();

	constructor(
		program: BoundProgram,
		host: HostScope,
		private readonly invoke: (
			p: BoundProcedure,
			args: readonly Ref[],
			run: RunContext,
		) => MaybeValue,
	) {
		for (const name of host.lazyUserForms) {
			const key = name.toLowerCase();
			const m = program.module(key);
			const object = host.documentObjects.get(key);
			if (m?.kind !== 'document' || !object || this.modules.has(key)) continue;
			const form: Form = {
				host: object,
				module: m,
				handler: m.handler('UserForm', 'Initialize'),
				state: 'idle',
			};
			this.modules.set(key, form);
			// A global may expose this same form under a second name. Never guess
			// when several documents share a host object.
			this.aliases.set(object, this.aliases.has(object) ? null : form);
		}
	}

	reset(): void {
		for (const form of this.modules.values()) form.state = 'idle';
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
			if (form.state !== 'idle' || !this.eligible(form)) return action(f);
			return andThen(this.initialize(form, f.run), () => action(f));
		};
	}

	variable<T>(symbol: VariableSymbol | ParamSymbol, action: Action<T>): Action<T> {
		return symbol.kind === 'variable' && symbol.scope === 'module'
			? this.use(symbol.module, action)
			: action;
	}

	/** Load and Unload evaluate their subject once. Only an exact selected
	 * document object can reach the host callback. Never dispatch an arbitrary member. */
	statement(unload: boolean, subject: Value, run: RunContext): MaybeValue {
		const object = objectOf(subject);
		const instance = formOf(object);
		if (instance) {
			const { formInstances } = run.services;
			return unload ? formInstances.unload(instance, run) : formInstances.load(instance, run);
		}
		const form = this.aliases.get(object);
		if (!form || !this.eligible(form)) throw new VbaRuntimeError(445);
		const loaded = this.initialize(form, run);
		return unload ? andThen(loaded, () => this.unload(form, run)) : loaded;
	}

	private eligible(form: Form): boolean {
		return form.state !== 'idle' || form.host.typeName().toLowerCase() === 'userform';
	}

	private initialize(form: Form, run: RunContext): MaybeValue {
		if (form.state !== 'idle') return EMPTY;
		// Mark before invoking so Me, self-references, callbacks and cycles between
		// forms can use the instance while its initializer is still on the stack.
		form.state = 'loading';
		const fail = (error: unknown): never => {
			form.state = 'idle';
			throw error;
		};
		try {
			const result = form.handler ? this.invoke(form.handler, [], run) : EMPTY;
			const done = () => {
				form.state = 'loaded';
				return EMPTY;
			};
			return result instanceof Promise ? result.then(done, fail) : done();
		} catch (error) {
			return fail(error);
		}
	}

	private unload(form: Form, run: RunContext): MaybeValue {
		const close = run.services.host.unloadUserForm;
		if (!close) throw new VbaRuntimeError(445);
		if (form.state !== 'loaded')
			throw new VbaRuntimeError(365, 'Unable to unload within this context');
		form.state = 'closing';
		let closed = false;
		const finish = (): void => {
			form.state = closed ? 'idle' : 'loaded';
			if (closed) run.services.moduleState(form.module).unload();
		};
		let result: MaybeValue;
		try {
			// Cancel is a writable ByRef Integer. A nonzero value leaves the old
			// controls, module variables and initialization state intact.
			const query = form.module.handler('UserForm', 'QueryClose');
			const cancel = new ScalarCell(2, run.session);
			const mode = new ScalarCell(2, run.session);
			mode.set(vInt(1)); // vbFormCode
			const queried = query ? this.invoke(query, [cancel, mode], run) : EMPTY;
			result = andThen(queried, () => {
				const answer = cancel.get();
				if (answer.vt !== 2 || answer.v !== 0) return EMPTY;
				return andThen(run.answer(close(form.module.name, form.host)), (visible) => {
					closed = true;
					const deactivate = visible && form.module.handler('UserForm', 'Deactivate');
					return deactivate ? this.invoke(deactivate, [], run) : EMPTY;
				});
			});
		} catch (error) {
			finish();
			throw error;
		}
		if (result instanceof Promise) return result.finally(finish);
		finish();
		return result;
	}
}
