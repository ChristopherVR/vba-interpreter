// The `On Error` state of one procedure activation ([MS-VBAL] 5.4.4) and the transitions of
// On Error, Resume and a trapped error.
import { VbaRuntimeError, type ErrObject } from '../runtime/index';
import { isTrappable } from '../exec/index';

export class ErrorHandlerState {
	/** `goto0` errors propagate, `next` is Resume Next, `label` jumps to `target`. */
	mode: 'goto0' | 'next' | 'label' = 'goto0';
	/** The instruction of the handler label. */
	target = -1;
	/** True while the handler runs: a new error then propagates to the caller. */
	handling = false;
	/** The instruction that raised the error being handled. */
	errorPc = -1;

	/** `On Error GoTo label` / `Resume Next` / `GoTo 0`; any On Error clears Err. */
	set(mode: 'goto0' | 'next' | 'label', target: number, err: ErrObject): void {
		this.mode = mode;
		this.target = target;
		err.clear();
	}

	/** `On Error GoTo -1`: leaves the handler without resuming, so a new error can be trapped. */
	reset(err: ErrObject): void {
		this.handling = false;
		err.clear();
	}

	/**
	 * Decides where an error raised by instruction `pc` goes: the instruction to continue at, or
	 * a rethrow when this activation does not trap it.
	 */
	trap(e: unknown, pc: number, err: ErrObject, next: number = pc + 1): number {
		if (!isTrappable(e) || this.mode === 'goto0' || this.handling) throw e;
		err.capture(e);
		if (this.mode === 'next') return next;
		this.handling = true;
		this.errorPc = pc;
		return this.target;
	}

	/** `Resume` (`retry`), `Resume Next` or `Resume label`: leaves the handler and clears Err. */
	resume(
		kind: 'retry' | 'next' | 'label',
		label: number,
		err: ErrObject,
		nextOf: (pc: number) => number = (pc) => pc + 1,
	): number {
		if (!this.handling) throw new VbaRuntimeError(20);
		this.handling = false;
		err.clear();
		return kind === 'retry' ? this.errorPc : kind === 'next' ? nextOf(this.errorPc) : label;
	}
}

/** The instruction Resume Next continues at after an error in instruction `pc`. */
export const nextOf = (
	code: readonly { readonly skip?: { readonly pc: number } }[],
	pc: number,
): number => code[pc]?.skip?.pc ?? pc + 1;
