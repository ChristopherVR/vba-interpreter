// The objects of form modules (`kind: 'form'`): a class whose lifecycle events are UserForm_*,
// with a default instance named like the module, `Load` and `Unload`. The language side works
// without a host; what a form looks like (Show, Hide, Caption, its controls) belongs to the object
// `createUserForm` gives for each instance, whose members and events the instance takes on.
import { EMPTY, VbaRuntimeError, vInt, type VbaObject } from '../runtime/index';
import type { BoundModule, BoundProcedure } from '../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from './async';
import { ClassInstance } from './objects/class-instance';
import { handlerSink } from './objects/events';
import { LoadedForms } from './loaded-forms';
import type { RunContext } from './run-context';
import type { Services } from './services';
import { ScalarCell } from './storage';

type State = 'loading' | 'loaded' | 'closing' | 'unloaded';

export class FormInstances {
	private readonly states = new WeakMap<ClassInstance, State>();
	/** The global `UserForms`. */
	readonly loaded: LoadedForms;

	constructor(private readonly services: Services) {
		this.loaded = new LoadedForms(services);
	}

	private setState(form: ClassInstance, state: State): void {
		this.states.set(form, state);
		this.loaded.mark(form, state !== 'unloaded');
	}

	/** Forgets which forms are loaded (End and Reset). */
	reset(): void {
		this.loaded.clear();
	}

	/** The last reference to a form went: it leaves `UserForms` without an Unload. */
	terminated(form: ClassInstance): void {
		this.loaded.mark(form, false);
	}

	/** Gives a new instance its host object and runs UserForm_Initialize. */
	initialize(form: ClassInstance, run: RunContext): MaybeValue {
		this.setState(form, 'loading');
		const create = this.services.host.createUserForm;
		return settle(
			() =>
				andThen(run.answer(create?.(form.module.name, form)), (object) => {
					if (object) this.adopt(form, object);
					return this.event(form, 'Initialize', [], run);
				}),
			(ok) => this.setState(form, ok ? 'loaded' : 'unloaded'),
		);
	}

	private adopt(form: ClassInstance, object: VbaObject): void {
		form.base = object;
		if (!object.connect) return;
		const { connections } = this.services;
		const off = object.connect(
			handlerSink(this.services, handlers(form.module), form, (work, halted) =>
				this.services.enterModal(() => form.awaited > 0, work, halted),
			),
		);
		const link = {
			detach: () => {
				off();
				connections.delete(link);
			},
		};
		connections.add(link);
		form.onTerminated = link.detach;
	}

	/** `Load form`: evaluating it made the instance; one that was unloaded initializes again. */
	load(form: ClassInstance, run: RunContext): MaybeValue {
		if (this.states.get(form) !== 'unloaded') return EMPTY;
		this.setState(form, 'loading');
		return settle(
			() => this.event(form, 'Initialize', [], run),
			(ok) => this.setState(form, ok ? 'loaded' : 'unloaded'),
		);
	}

	/**
	 * `Unload form`: QueryClose may cancel; then the host closes it, and a default instance is let
	 * go, so UserForm_Terminate runs once nothing else holds the form.
	 */
	unload(form: ClassInstance, run: RunContext): MaybeValue {
		const state = this.states.get(form);
		if (state === 'unloaded') return EMPTY;
		if (state !== 'loaded') throw new VbaRuntimeError(365, 'Unable to unload within this context');
		this.setState(form, 'closing');
		const { host, session } = this.services;
		const cancel = new ScalarCell(2, session);
		const mode = new ScalarCell(2, session);
		mode.set(vInt(1)); // vbFormCode
		let closed = false;
		const close = (): MaybeValue => {
			const answer = cancel.get();
			if (answer.vt !== 2 || answer.v !== 0) return EMPTY;
			const visible =
				form.base && host.unloadUserForm ? host.unloadUserForm(form.module.name, form.base) : false;
			return andThen(run.answer(visible), (shown) => {
				closed = true;
				return shown ? this.event(form, 'Deactivate', [], run) : EMPTY;
			});
		};
		return settle(
			() => andThen(this.event(form, 'QueryClose', [cancel, mode], run), close),
			() => {
				this.setState(form, closed ? 'unloaded' : 'loaded');
				if (closed) this.services.dropDefault(form);
			},
		);
	}

	private event(
		form: ClassInstance,
		name: string,
		args: readonly ScalarCell[],
		run: RunContext,
	): MaybeValue {
		const p = form.module.handler('UserForm', name);
		return p ? this.services.invoke(p, args.slice(0, p.params.length), [], form, run) : EMPTY;
	}
}

/** The form object `v` holds when it is an instance of a form module, else null. */
export const formOf = (o: VbaObject): ClassInstance | null =>
	o instanceof ClassInstance && o.module.kind === 'form' ? o : null;

/** Host events by lower-case name: `Click` is UserForm_Click, `OK_Click` the control's handler. */
function handlers(m: BoundModule): Map<string, BoundProcedure> {
	const out = new Map<string, BoundProcedure>();
	for (const [name, group] of m.groups) {
		if (group.method?.kind !== 'Sub') continue;
		out.set(name, group.method);
		if (name.startsWith('userform_')) out.set(name.slice('userform_'.length), group.method);
	}
	return out;
}

/** Calls `done` once, whether the work succeeds or throws, now or later. */
function settle<T>(start: () => MaybePromise<T>, done: (ok: boolean) => void): MaybePromise<T> {
	let work: MaybePromise<T>;
	try {
		work = start();
	} catch (e) {
		done(false);
		throw e;
	}
	if (work instanceof Promise)
		return work.then(
			(v) => {
				done(true);
				return v;
			},
			(e: unknown) => {
				done(false);
				throw e;
			},
		);
	done(true);
	return work;
}
