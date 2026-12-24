// What one activation of a procedure holds: its cells, and what its caller lent it until it returns.
import { vUdt, type Ref, type Value } from '../runtime/index';
import { isHeld, release, retain } from './objects/lifetime';
import { AnsweredCell } from './settle-parameters';
import { ElementRef, FieldRef, LentCell, ScalarCell, TempCell, releaseCell } from './storage';

/** The cells of one activation, and what its caller lent it until it returns. */
export interface Activation {
	readonly slots: Ref[];
	/**
	 * The cells the activation made (all but the caller's ByRef references), released on leave. A
	 * scalar variable has nothing to release and is left out.
	 */
	owned: Ref[] | undefined;
	/** A caller's temporary objects, and records whose field is passed ByRef: kept for the call. */
	held: Value[] | undefined;
	/** Arrays whose element is passed ByRef: they cannot be resized meanwhile (error 10). */
	locks: ElementRef[] | undefined;
	/** Parameters that stand for a variable of another type, which takes their value at the end. */
	back: { readonly to: Ref; readonly from: Ref }[] | undefined;
}

/**
 * A Variant parameter given a variable declared as an object has a reference of its own, which the
 * variable takes when the call ends (conformance case object_for_byref_variant).
 */
export function copied(variable: Ref, a: Activation): Ref {
	const cell = new LentCell();
	cell.set(variable.get());
	(a.back ??= []).push({ to: variable, from: cell });
	own(a, cell);
	return cell;
}

/** The arrays among `args` that the caller made for the call. */
export const madeArrays = (a: Activation, args: readonly (Ref | null)[]): Value[] =>
	args.flatMap((arg, i) => {
		const v = isArrayTemp(arg) ? a.slots[i]?.get() : undefined;
		return v?.vt === 8192 ? [v] : [];
	});

export function own(a: Activation, cell: Ref): void {
	if (!(cell instanceof ScalarCell)) (a.owned ??= []).push(cell);
}

/** Gives back what the activation's own cells hold, the last one first. */
export function releaseOwned({ owned }: Activation): void {
	if (owned) for (let i = owned.length - 1; i >= 0; i--) releaseCell(owned[i] as Ref);
}

export const isArrayTemp = (arg: Ref | null): boolean =>
	arg instanceof TempCell && arg.value.vt === 8192;

/** What a call holds of an argument while it runs: a temporary object, an element's array. */
export function borrow(arg: Ref | null, copied: boolean, a: Activation): void {
	if (arg instanceof AnsweredCell) borrow(arg.variable, copied, a);
	else if (arg instanceof TempCell && isHeld(arg.value)) {
		retain(arg.value);
		(a.held ??= []).push(arg.value);
	} else if (!copied && arg instanceof ElementRef) {
		arg.array.locked++;
		if (arg.inVariant) arg.array.held++;
		arg.array.retain();
		(a.locks ??= []).push(arg);
	} else if (!copied && arg instanceof FieldRef) {
		const record = vUdt(arg.udt);
		retain(record);
		(a.held ??= []).push(record);
	}
}

/** Stores the parameters of another type than their variables; the first error is the caller's. */
export function writeBack(
	back: NonNullable<Activation['back']>,
): { readonly error: unknown } | undefined {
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
export function unhold(a: Activation): void {
	if (a.held) for (const v of a.held) release(v);
	if (!a.locks) return;
	for (const { array, inVariant } of a.locks) {
		array.locked--;
		if (inVariant) array.held--;
		array.release();
	}
}
