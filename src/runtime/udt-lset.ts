// `LSet a = b` between user-defined types ([MS-VBAL] 5.4.3.6, which copies the data of the
// expression into the variable and leaves how it is stored and copied to the implementation): a
// copy of the source record's memory image into the target's, up to the shorter of the two.
//
// A field that holds a pointer (a variable-length String, a Variant, an object, a dynamic array)
// has no image here. Between two variables of one type each field still lands on itself, so the
// target ends up with the source's values: they are copied as an assignment copies them, each
// record owning its own, where Office leaves two owners of one block. Between different types what
// a pointer lands on is not defined, and the copy is refused (445).
// Moved here from the interpreter so every executor shares it.
import { DEFAULT_ENV, type VbaEnv } from './env';
import { notSupported } from './errors';
import { assignRecord, type Udt } from './udt';
import { imageOf, layoutOf, overwrite } from './udt-image';
import { vStr, type Value } from './value';

/** The characters of a record of fixed-length strings, or null when another field is present. */
function image(u: Udt): string | null {
	let out = '';
	for (let i = 0; i < u.type.fields.length; i++) {
		const field = u.type.fields[i];
		const v = u.values[i] as Value;
		if (field?.fixedLength !== undefined && v.vt === 8) out += v.v;
		else if (v.vt === 36) {
			const inner = image(v.v);
			if (inner === null) return null;
			out += inner;
		} else return null;
	}
	return out;
}

/** Spreads `text` over the target's fields in order; returns the position after the last used. */
function spread(u: Udt, text: string, at: number): number {
	for (let i = 0; i < u.type.fields.length; i++) {
		const field = u.type.fields[i];
		const v = u.values[i] as Value;
		if (v.vt === 36) at = spread(v.v, text, at);
		else if (field?.fixedLength !== undefined) {
			u.values[i] = vStr(text.slice(at, at + field.fixedLength));
			at += field.fixedLength;
		}
	}
	return at;
}

/** `LSet target = source` for records: the source's image, padded with spaces or cut to size. */
export function lsetRecord(target: Udt, source: Value, env: VbaEnv = DEFAULT_ENV): void {
	const to = image(target);
	const from = source.vt === 36 ? image(source.v) : null;
	if (to === null || from === null) {
		const a = layoutOf(target, env);
		const b = source.vt === 36 ? layoutOf(source.v, env) : null;
		if (!a || !b) {
			if (source.vt === 36 && source.v.type === target.type)
				return assignRecord(target, source.v, env);
			return notSupported('LSet between different user-defined types that hold references');
		}
		const bytes = imageOf(a);
		bytes.set(imageOf(b).subarray(0, bytes.length));
		return overwrite(a, bytes);
	}
	spread(target, from.slice(0, to.length).padEnd(to.length, ' '), 0);
}
