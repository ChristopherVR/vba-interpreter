// Storage factories: for a declared type, the function that creates a fresh variable of it
// ([MS-VBAL] 5.2.3.1.3 default values). Fixed array bounds are constant expressions, evaluated
// once when the factory is built.
import {
	VT,
	VbaArray,
	VbaRuntimeError,
	defaultFor,
	vObj,
	type ArrayOptions,
	type Ref,
	type Value,
} from '../../runtime/index';
import type { ArrayBound } from '../../lang/index';
import type { StaticType } from '../../semantic/index';
import type { Services } from '../services';
import {
	ArrayCell,
	AutoNewArray,
	AutoNewCell,
	FixedStringCell,
	ObjectCell,
	ScalarCell,
	UdtCell,
	VariantCell,
} from '../storage';
import type { Creator } from '../as-new';
import type { ConstEvaluator } from './const-eval';
import type { RunContext } from '../run-context';

/** The element `VarType` of arrays of a static type. */
export function elementVt(t: StaticType): number {
	switch (t.kind) {
		case 'scalar':
			return t.vt;
		case 'object':
			return VT.Object;
		case 'udt':
			return VT.UserDefinedType;
		default:
			return VT.Variant;
	}
}

export interface CellOptions {
	readonly bounds: readonly ArrayBound[] | null;
	readonly isNew: boolean;
	/** Option Base of the declaring module. */
	readonly base: number;
}

export class CellFactories {
	constructor(
		private readonly services: Services,
		private readonly consts: ConstEvaluator,
	) {}

	/** The factory for a variable of `type`. */
	make(type: StaticType, options: CellOptions): () => Ref {
		const env = this.services.session;
		switch (type.kind) {
			case 'variant':
				return () => new VariantCell();
			case 'scalar': {
				if (type.fixedLength) {
					const n = this.consts.number(type.fixedLength);
					return () => new FixedStringCell(n, env);
				}
				const vt = type.vt;
				const initial = defaultFor(vt);
				return () => new ScalarCell(vt, env, initial);
			}
			case 'object': {
				const cast = this.services.castObject(type);
				if (options.isNew) {
					const create = this.creator(type);
					return () => new AutoNewCell(create, cast);
				}
				return () => new ObjectCell(cast);
			}
			case 'udt': {
				const udt = this.services.udtType(type.udt);
				return () => new UdtCell(udt);
			}
			case 'array': {
				const array = this.array(type.element, options, true);
				return () => new ArrayCell(array(), env);
			}
		}
	}

	/** The factory for an array: `owned` when it is made for a variable, not for a record. */
	array(element: StaticType, options: CellOptions, owned: boolean): () => VbaArray {
		const env = this.services.session;
		const vt = elementVt(element);
		const bounds = (options.bounds ?? []).map((b) => ({
			lo: b.lower ? this.consts.number(b.lower) : options.base,
			hi: this.consts.number(b.upper),
		}));
		const made: ArrayOptions = {
			...this.elementOptions(element),
			fixed: bounds.length > 0,
			env,
			// Arrays that can hold objects count their elements' references (Class_Terminate).
			counting: owned && element.kind !== 'scalar',
		};
		if (options.isNew && element.kind === 'object') {
			const create = this.creator(element);
			return () => new AutoNewArray(vt, bounds, made, create);
		}
		return () => new VbaArray(vt, bounds, made);
	}

	/** Creates a new object of `type` (for As New). */
	creator(type: StaticType): Creator {
		const create = (): Value => {
			const run = this.services.activeRun();
			const r = run.debugger
				? run.debugger.synchronous(() => this.services.createObject(type, run))
				: this.services.createObject(type, run);
			if (r instanceof Promise) {
				r.catch(() => undefined);
				throw new VbaRuntimeError(51, 'As New with an asynchronous Class_Initialize');
			}
			return r;
		};
		return Object.assign(create, {
			later: (run: RunContext) => this.services.createObject(type, run),
		});
	}

	/** What a place of an object type does with an object stored in it. */
	cast(type: StaticType): (v: Value) => Value {
		return this.services.castObject(type);
	}

	/** Element storage for declared arrays; the remaining types use their normal defaults. */
	elementOptions(
		t: StaticType,
	): Pick<ArrayOptions, 'init' | 'elementSize' | 'fixedStringLength' | 'cast'> {
		if (t.kind === 'udt') {
			const udt = this.services.udtType(t.udt);
			return { init: () => ({ vt: 36, v: udt.create() }), elementSize: udt.size };
		}
		if (t.kind === 'object') return { init: () => vObj(null), cast: this.cast(t) };
		if (t.kind === 'scalar' && t.fixedLength)
			return { fixedStringLength: this.consts.number(t.fixedLength) };
		return {};
	}
}
