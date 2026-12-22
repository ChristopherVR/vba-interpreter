// A ParamArray ([MS-VBAL] 5.3.1.5, 5.3.1.11): a Variant array whose elements stand for the caller's
// variables, so the callee reads their present values and `args(0) = 1` changes the caller's
// variable. Arguments that are not variables are plain elements. Resizing or erasing the array, or
// assigning it to another variable, breaks the link: what remains are values.
import {
	MISSING,
	VbaArray,
	arrayOf,
	type Bound,
	type Ref,
	type Value,
	type VbaEnv,
} from '../runtime/index';
import { release, retain } from './objects/lifetime';
import { AutoNewCell, TempCell } from './storage';

const valueOf = (ref: Ref | null): Value =>
	ref === null ? MISSING : ref instanceof AutoNewCell ? ref.peek() : ref.get();

class ParamArray extends VbaArray {
	private links: (Ref | null)[];

	constructor(
		refs: readonly (Ref | null)[],
		private readonly shares: VbaEnv,
	) {
		super(12, [], { env: shares });
		const plain = arrayOf(
			refs.map((ref) => (ref instanceof TempCell || ref === null ? valueOf(ref) : MISSING)),
			0,
			shares,
		);
		this.bounds = plain.bounds;
		this.data = plain.data;
		this.links = refs.map((ref) => (ref instanceof TempCell ? null : ref));
	}

	/** The elements it holds itself: a variable's value is counted by the variable. */
	protected override get contents(): readonly Value[] {
		return this.links.length === 0 ? this.data : this.data.filter((_, i) => !this.links[i]);
	}

	/** `refresh` writes the elements directly. */
	protected override get tracked(): boolean {
		return false;
	}

	/** The elements become values of its own, for a change that ends the link; undone if it fails. */
	private unlinked(change: () => void): void {
		this.refresh();
		const { links } = this;
		const mirrored = this.owned ? this.data.filter((_, i) => links[i]) : [];
		this.links = [];
		for (const v of mirrored) retain(v);
		try {
			change();
		} catch (e) {
			this.links = links;
			for (const v of mirrored) release(v);
			throw e;
		}
	}

	/** Brings the elements up to date with the variables they stand for. */
	refresh(): void {
		for (let i = 0; i < this.links.length; i++) {
			const ref = this.links[i];
			if (ref) this.data[i] = valueOf(ref);
		}
	}

	private link(indices: readonly number[]): { ref: Ref; at: number } | null {
		const at = this.offset(indices);
		const ref = this.links[at];
		return ref ? { ref, at } : null;
	}

	override get(indices: readonly number[]): Value {
		const link = this.link(indices);
		return link ? (this.data[link.at] = link.ref.get()) : super.get(indices);
	}

	override get1(index: number): Value {
		return this.get([index]);
	}

	override set(indices: readonly number[], value: Value): void {
		const link = this.link(indices);
		if (!link) return super.set(indices, value);
		link.ref.set(value);
		this.data[link.at] = valueOf(link.ref);
	}

	override set1(index: number, value: Value): void {
		this.set([index], value);
	}

	override redim(bounds: readonly Bound[], preserve = false, inVariant = false): void {
		this.unlinked(() => super.redim(bounds, preserve, inVariant));
	}

	override erase(): void {
		this.unlinked(() => super.erase());
	}

	override shallowCopy(): VbaArray {
		this.refresh();
		const copy = new VbaArray(12, [], { env: this.shares });
		copy.bounds = this.bounds.map((b) => ({ ...b }));
		copy.data = this.data.slice();
		return copy;
	}

	override values(): readonly Value[] {
		this.refresh();
		return super.values();
	}
}

/** The cell of a ParamArray parameter: whole-array reads see the caller's present values. */
export class ParamArrayCell implements Ref {
	private value: Value;

	constructor(refs: readonly (Ref | null)[], env: VbaEnv) {
		this.value = { vt: 8192, v: new ParamArray(refs, env) };
		retain(this.value);
	}

	get(): Value {
		if (this.value.vt === 8192 && this.value.v instanceof ParamArray) this.value.v.refresh();
		return this.value;
	}

	set(value: Value): void {
		const old = this.value;
		retain(value);
		this.value = value;
		release(old);
	}
}
