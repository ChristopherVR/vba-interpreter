// The memory of a record as bytes, for `LSet a = b` between user-defined types: each field at the
// offset and alignment 64-bit Office gives it (udt-memory.ts measures the same layout). Fields
// that hold pointers (variable-length strings, objects, Variants, dynamic arrays) have no image
// this runtime could copy: null.
import { chargeWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { SCALAR_BYTES, scalarFrom, scalarInto } from './scalar-bytes';
import type { Udt } from './udt';
import { VT, vStr, type Value } from './value';

/** One plain field or array element: where its bytes are and the slot it lives in. */
interface Leaf {
	readonly at: number;
	readonly size: number;
	/** A fixed-length string's characters (two bytes each). */
	readonly text: boolean;
	readonly slots: Value[];
	readonly index: number;
}

interface Layout {
	readonly leaves: readonly Leaf[];
	readonly bytes: number;
}

const MAX_DEPTH = 128;
const align = (n: number, unit: number): number => Math.ceil(n / unit) * unit;

/** Lays out a record's plain fields, or null when one of them holds a pointer. */
export function layoutOf(root: Udt, env: VbaEnv): Layout | null {
	const leaves: Leaf[] = [];
	/** Adds a slot at `at` or after; its end and alignment, or null. */
	const slot = (
		slots: Value[],
		index: number,
		vt: number,
		fixedLength: number | undefined,
		at: number,
		depth: number,
	): { end: number; unit: number } | null => {
		const v = slots[index] as Value;
		if (v.vt === VT.UserDefinedType) {
			const unit = unitOf(v.v, depth + 1);
			const end = unit === null ? null : record(v.v, align(at, unit), depth + 1);
			return end === null || unit === null ? null : { end: align(end, unit), unit };
		}
		if (v.vt === VT.Array) {
			if (!v.v.fixed) return null;
			let end = at;
			let unit = 1;
			const items = v.v.slots;
			for (let i = 0; i < items.length; i++) {
				const r = slot(items, i, v.v.elemVt, v.v.fixedStringLength, end, depth);
				if (!r) return null;
				({ end, unit } = r);
			}
			return { end, unit };
		}
		const text = fixedLength !== undefined;
		const size = text ? 2 * fixedLength : vt === VT.Variant ? undefined : SCALAR_BYTES[vt];
		if (size === undefined) return null;
		if (leaves.length >= env.limits.maxArrayElements) throw new VbaRuntimeError(7);
		const unit = text ? 1 : size;
		const from = align(at, unit);
		leaves.push({ at: from, size, text, slots, index });
		return { end: from + size, unit };
	};
	const record = (u: Udt, at: number, depth: number): number | null => {
		if (depth > MAX_DEPTH) throw new VbaRuntimeError(28);
		for (const [i, f] of u.type.fields.entries()) {
			const r = slot(u.values, i, f.vt, f.fixedLength, at, depth);
			if (!r) return null;
			at = r.end;
		}
		return at;
	};
	/** The largest alignment of a record's fields. */
	const unitOf = (u: Udt, depth: number): number | null => {
		if (depth > MAX_DEPTH) throw new VbaRuntimeError(28);
		let unit = 1;
		for (const [i, f] of u.type.fields.entries()) {
			let v = u.values[i] as Value;
			let vt = f.vt;
			let text = f.fixedLength !== undefined;
			if (v.vt === VT.Array) {
				vt = v.v.elemVt;
				text = v.v.fixedStringLength !== undefined;
				v = v.v.slots[0] ?? v;
			}
			const own =
				v.vt === VT.UserDefinedType ? unitOf(v.v, depth + 1) : text ? 1 : SCALAR_BYTES[vt];
			if (own === null || own === undefined) return null;
			unit = Math.max(unit, own);
		}
		return unit;
	};
	const unit = unitOf(root, 0);
	const end = unit === null ? null : record(root, 0, 0);
	if (end === null || unit === null) return null;
	chargeWork(env, leaves.length);
	return { leaves, bytes: align(end, unit) };
}

/** The bytes of a laid out record. */
export function imageOf(l: Layout): Uint8Array {
	const out = new Uint8Array(l.bytes);
	const view = new DataView(out.buffer);
	for (const { at, text, slots, index } of l.leaves) {
		const v = slots[index] as Value;
		if (!text) scalarInto(view, at, v);
		else if (v.vt === VT.String)
			for (let i = 0; i < v.v.length; i++) view.setUint16(at + 2 * i, v.v.charCodeAt(i), true);
	}
	return out;
}

/** Writes bytes over a laid out record's fields. */
export function overwrite(l: Layout, bytes: Uint8Array): void {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	for (const { at, size, text, slots, index } of l.leaves) {
		if (!text) {
			slots[index] = scalarFrom(view, at, (slots[index] as Value).vt);
			continue;
		}
		let s = '';
		for (let i = 0; i < size; i += 2) s += String.fromCharCode(view.getUint16(at + i, true));
		slots[index] = vStr(s);
	}
}
