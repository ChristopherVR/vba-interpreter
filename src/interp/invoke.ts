// Calling a procedure: its parameters bound to the caller's references (ByRef) or to new cells
// (ByVal, Optional, ParamArray), its locals and Static variables, the frame it runs in, and what
// leaving it releases (locals, With subjects, held temporaries), on a normal exit or an error.
import { VbaRuntimeError, type Ref, type Value } from '../runtime/index';
import type { BoundProcedure } from '../semantic/index';
import type { CompileGate } from '../exec/compile-gate';
import { VbaCompileError, isTrappable } from '../exec/outcome';
import type { MaybePromise, MaybeValue } from './async';
import type { CompiledProcedure } from './compile/types';
import { collectGarbage, execute } from './executor';
import { Frame, closeCursors } from './frame';
import type { ClassInstance } from './objects/class-instance';
import { isHeld, release, retain } from './objects/lifetime';
import type { RunContext } from './run-context';
import {
	borrow,
	copied,
	isArrayTemp,
	madeArrays,
	own,
	releaseOwned,
	unhold,
	writeBack,
	type Activation,
} from './activation';
import type { Services } from './services';
import { ParamArrayCell } from './param-array';
import { mustAsk, settled } from './settle-parameters';
import {
	AutoNewCell,
	ElementRef,
	FieldRef,
	ScalarCell,
	TempCell,
	VariantCell,
	holdsType,
	isObjectPlace,
	standing,
} from './storage';

const NO_REFS: readonly Ref[] = [];

export class ProcedureInvoker {
	constructor(
		private readonly services: Services,
		private readonly gate: CompileGate | null,
	) {}

	invoke(
		p: BoundProcedure,
		args: readonly (Ref | null)[],
		rest: readonly (Ref | null)[],
		instance: ClassInstance | null,
		run: RunContext,
	): MaybeValue {
		if (!mustAsk(p, args)) return this.start(p, args, rest, instance, run, undefined);
		const start = (given: readonly (Ref | null)[], bound: () => void) =>
			this.start(p, given, rest, instance, run, bound);
		return settled(p, args, rest, instance, run, start);
	}

	/** Runs `p` with arguments its parameters can convert; `bound` is told when they have them. */
	private start(
		p: BoundProcedure,
		args: readonly (Ref | null)[],
		rest: readonly (Ref | null)[],
		instance: ClassInstance | null,
		run: RunContext,
		bound: (() => void) | undefined,
	): MaybeValue {
		const broken = this.gate?.moduleError(p.module);
		if (broken) throw new VbaCompileError(broken);
		const code = this.services.compiled(p);
		run.guard.enter();
		const a: Activation = {
			slots: new Array<Ref>(p.frameSize),
			owned: undefined,
			held: undefined,
			locks: undefined,
			back: undefined,
		};
		try {
			this.bind(code, p.params.length, args, rest, a);
		} catch (e) {
			releaseOwned(a);
			unhold(a);
			run.guard.leave();
			throw e;
		}
		const statics = code.statics.length > 0 ? this.statics(p, code, instance) : NO_REFS;
		const me =
			instance ??
			(p.module.kind === 'document'
				? (this.services.host.documentObjects.get(p.module.name.toLowerCase()) ?? null)
				: null);
		const f = new Frame(code, run, a.slots, me, instance, statics);
		instance?.retain();
		bound?.();
		run.debugger?.enter(f);
		let r;
		try {
			r = execute(f);
		} catch (e) {
			return this.fail(f, a, args, e);
		}
		if (r instanceof Promise)
			return r.then(
				() => this.leave(f, a, args, true),
				(e: unknown) => this.fail(f, a, args, e),
			);
		return this.leave(f, a, args, true);
	}

	/** Ends an activation, on its normal exit (`returns`) or for an error, and gives its result. */
	private leave(f: Frame, a: Activation, args: readonly (Ref | null)[], returns: boolean): Value {
		const { run, instance } = f;
		const failure = returns && a.back ? writeBack(a.back) : undefined;
		run.debugger?.leave();
		// What an array made for a call that fails holds goes after the call's other temporaries.
		const arrays = returns ? undefined : madeArrays(a, args);
		if (arrays) for (const v of arrays) retain(v);
		if (f.handler.handling) this.services.session.err.clear();
		const value = (a.slots[f.code.params.length] as Ref).get();
		// Locals, With subjects and Me go at the callee's depth, so an error exit can collect them.
		// Office orders locals by something in their names; the reverse of their declaration is ours.
		f.dropGroups();
		releaseOwned(a);
		if (f.with) for (const v of f.with) if (v) release(v);
		if (f.loops.length > 0) closeCursors(f);
		// What the caller lent goes with the caller's statement.
		run.guard.leave();
		unhold(a);
		if (arrays) for (const v of arrays) release(v);
		instance?.release();
		if (failure) throw failure.error;
		return value;
	}

	/** An error leaves the procedure: its locals terminate before any caller's handler runs. */
	private fail(
		f: Frame,
		a: Activation,
		args: readonly (Ref | null)[],
		e: unknown,
	): MaybePromise<never> {
		this.leave(f, a, args, false);
		// End, a limit, cancel, Stop and compile errors end the run without Class_Terminate, as
		// End does in Office (conformance case end_terminate).
		if (!isTrappable(e)) throw e;
		const g = collectGarbage(f.run, f.depth, f.since);
		if (g instanceof Promise)
			return g.then(() => {
				throw e;
			});
		throw e;
	}

	/** Fills the parameter, result and local slots of an activation. */
	private bind(
		code: CompiledProcedure,
		n: number,
		args: readonly (Ref | null)[],
		rest: readonly (Ref | null)[],
		a: Activation,
	): void {
		// `args` has no place for a ParamArray, which a Property Let has before its value.
		let next = 0;
		for (let i = 0; i < n; i++) {
			const plan = code.params[i] as CompiledProcedure['params'][number];
			const arg = plan.paramArray ? null : standing(args[next++] ?? null);
			// The usual scalars: a variable of the parameter's own type, or a value for a scalar cell.
			if (plan.scalar) {
				if (arg instanceof ScalarCell) {
					if (plan.byRef && arg.vt === plan.stores) {
						a.slots[i] = arg;
						continue;
					}
				} else if (arg instanceof TempCell && !isHeld(arg.value)) {
					const made = plan.cell();
					made.set(arg.value);
					a.slots[i] = made;
					continue;
				}
			}
			let cell: Ref;
			if (plan.paramArray) {
				cell = new ParamArrayCell(
					rest.map((ref) => (isObjectPlace(ref) ? copied(ref, a) : ref)),
					this.services.session,
				);
				// An array made for the call belongs to the ParamArray alone; an object lives on.
				for (const ref of rest) if (!isArrayTemp(ref)) borrow(ref, false, a);
			} else if (arg === null) {
				if (!plan.optional) throw new VbaRuntimeError(449);
				cell = plan.cell();
				if (plan.omitted) cell.set(plan.omitted);
			} else if (plan.byRef && !(arg instanceof TempCell) && !holdsType(arg, plan.stores)) {
				// A late-bound call, or an element of an array in a Variant: the parameter is still a
				// variable of its own type, and the caller's takes its value when the call ends.
				cell = plan.cell();
				cell.set(arg.get());
				(a.back ??= []).push({ to: arg, from: cell });
			} else if (plan.byRef && plan.variant && isObjectPlace(arg)) {
				cell = copied(arg, a);
				borrow(arg, false, a);
				a.slots[i] = cell;
				continue;
			} else if (plan.byRef && !(arg instanceof TempCell)) {
				// The variable stays the caller's, but its object has to be of the declared class. An
				// As New variable is not created by looking at it.
				const lazy =
					arg instanceof AutoNewCell || arg instanceof ElementRef || arg instanceof FieldRef;
				plan.check?.(lazy ? arg.peek() : arg.get());
				cell = arg;
			} else {
				cell = plan.cell();
				const given = arg.get();
				if (plan.stores === 9 && given.vt !== 9) throw new VbaRuntimeError(424);
				cell.set(given);
			}
			if (cell !== arg) own(a, cell);
			// A ByRef parameter is the only holder of an array made for the call.
			if (!(plan.byRef && isArrayTemp(arg)))
				borrow(arg, cell !== arg && a.back?.at(-1)?.from !== cell, a);
			a.slots[i] = cell;
		}
		const result = code.result ? code.result() : new VariantCell();
		a.slots[n] = result;
		own(a, result);
		for (let j = 0; j < code.locals.length; j++) {
			const cell = (code.locals[j] as () => Ref)();
			a.slots[n + 1 + j] = cell;
			own(a, cell);
		}
	}

	/** The Static variables of a procedure: per instance in a class module, else per module. */
	private statics(
		p: BoundProcedure,
		code: CompiledProcedure,
		instance: ClassInstance | null,
	): Ref[] {
		const store = instance ? instance.statics : this.services.moduleState(p.module).statics;
		let s = store.get(p);
		if (!s) {
			s = code.statics.map((make) => make());
			store.set(p, s);
		}
		return s;
	}
}
