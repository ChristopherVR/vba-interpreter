// Calling a procedure: its parameters bound to the caller's references (ByRef) or to new cells
// (ByVal, Optional, ParamArray), its locals and Static variables, the frame it runs in, and what
// leaving it releases (locals, With subjects, held temporaries), on a normal exit or an error.
import { VbaRuntimeError, vUdt, type Ref, type Value, type VbaArray } from '../runtime/index';
import type { BoundProcedure } from '../semantic/index';
import type { CompileGate } from '../exec/compile-gate';
import { VbaCompileError, isTrappable } from '../exec/outcome';
import type { MaybePromise, MaybeValue } from './async';
import type { CompiledProcedure } from './compile/types';
import { collectGarbage, execute } from './executor';
import { Frame, closeCursors } from './frame';
import type { ClassInstance } from './objects/class-instance';
import { release, retain } from './objects/lifetime';
import type { RunContext } from './run-context';
import type { Services } from './services';
import { ParamArrayCell } from './param-array';
import { AnsweredCell, mustAsk, settled } from './settle-parameters';
import {
	AutoNewCell,
	ElementRef,
	FieldRef,
	TempCell,
	VariantCell,
	holdsType,
	releaseCell,
} from './storage';

/** The cells of one activation, and what its caller lent it until it returns. */
interface Activation {
	readonly slots: Ref[];
	/** The cells the activation made (all but the caller's ByRef references): released on leave. */
	readonly owned: Ref[];
	/** A caller's temporary objects, and records whose field is passed ByRef: kept for the call. */
	readonly held: Value[];
	/** Arrays whose element is passed ByRef: they cannot be resized meanwhile (error 10). */
	readonly locks: VbaArray[];
	/** Parameters that stand for a variable of another type, which takes their value at the end. */
	back?: { readonly to: Ref; readonly from: Ref }[];
}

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
		const a: Activation = { slots: new Array<Ref>(p.frameSize), owned: [], held: [], locks: [] };
		try {
			this.bind(code, p.params.length, args, rest, a);
		} catch (e) {
			for (let i = a.owned.length - 1; i >= 0; i--) releaseCell(a.owned[i] as Ref);
			unhold(a);
			run.guard.leave();
			throw e;
		}
		const statics = code.statics.length > 0 ? this.statics(p, code, instance) : [];
		const me =
			instance ??
			(p.module.kind === 'document'
				? (this.services.host.documentObjects.get(p.module.name.toLowerCase()) ?? null)
				: null);
		const f = new Frame(code, run, a.slots, me, instance, statics);
		instance?.retain();
		bound?.();
		run.debugger?.enter(f);
		const leave = (returns: boolean): Value => {
			const failure = returns && a.back ? writeBack(a.back) : undefined;
			run.debugger?.leave();
			if (f.handler.handling) this.services.session.err.clear();
			const value = (a.slots[p.params.length] as Ref).get();
			// Locals, With subjects and Me go at the callee's depth, so an error exit can collect them.
			// Locals go in reverse order of declaration, as in Office.
			for (let i = a.owned.length - 1; i >= 0; i--) releaseCell(a.owned[i] as Ref);
			for (const v of f.with) if (v) release(v);
			closeCursors(f);
			unhold(a);
			instance?.release();
			run.guard.leave();
			if (failure) throw failure.error;
			return value;
		};
		/** An error leaves the procedure: its locals terminate before any caller's handler runs. */
		const fail = (e: unknown): MaybePromise<never> => {
			leave(false);
			// End, a limit, cancel, Stop and compile errors end the run without Class_Terminate, as
			// End does in Office (conformance case end_terminate).
			if (!isTrappable(e)) throw e;
			const g = collectGarbage(run, f.depth, f.since);
			if (g instanceof Promise)
				return g.then(() => {
					throw e;
				});
			throw e;
		};
		let r;
		try {
			r = execute(f);
		} catch (e) {
			return fail(e);
		}
		if (r instanceof Promise) return r.then(() => leave(true), fail);
		return leave(true);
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
			const arg = plan.paramArray ? null : (args[next++] ?? null);
			let cell: Ref;
			if (plan.paramArray) {
				cell = new ParamArrayCell(rest, this.services.session);
				for (const ref of rest) borrow(ref, false, a);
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
			} else if (plan.byRef && !(arg instanceof TempCell)) {
				// The variable stays the caller's, but its object has to be of the declared class. An
				// As New variable is not created by looking at it.
				const lazy =
					arg instanceof AutoNewCell || arg instanceof ElementRef || arg instanceof FieldRef;
				plan.check?.(lazy ? arg.peek() : arg.get());
				cell = arg;
			} else {
				cell = plan.cell();
				cell.set(arg.get());
			}
			if (cell !== arg) a.owned.push(cell);
			borrow(arg, cell !== arg && a.back?.at(-1)?.from !== cell, a);
			a.slots[i] = cell;
		}
		const result = code.result ? code.result() : new VariantCell();
		a.slots[n] = result;
		a.owned.push(result);
		for (let j = 0; j < code.locals.length; j++) {
			const cell = (code.locals[j] as () => Ref)();
			a.slots[n + 1 + j] = cell;
			a.owned.push(cell);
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

/** What a call holds of an argument while it runs: a temporary object, an element's array. */
function borrow(arg: Ref | null, copied: boolean, a: Activation): void {
	if (arg instanceof AnsweredCell) borrow(arg.variable, copied, a);
	else if (arg instanceof TempCell && arg.value.vt === 9) {
		retain(arg.value);
		a.held.push(arg.value);
	} else if (!copied && arg instanceof ElementRef) {
		arg.array.locked++;
		arg.array.retain();
		a.locks.push(arg.array);
	} else if (!copied && arg instanceof FieldRef) {
		const record = vUdt(arg.udt);
		retain(record);
		a.held.push(record);
	}
}

/** Stores the parameters of another type than their variables; the first error is the caller's. */
function writeBack(back: NonNullable<Activation['back']>): { readonly error: unknown } | undefined {
	let failure: { error: unknown } | undefined;
	for (const { to, from } of back)
		try {
			to.set(from.get());
		} catch (error) {
			failure ??= { error };
		}
	return failure;
}

/** Gives back what the caller lent: held temporaries, and the arrays locked by ByRef elements. */
function unhold(a: Activation): void {
	for (const v of a.held) release(v);
	for (const array of a.locks) {
		array.locked--;
		array.release();
	}
}
