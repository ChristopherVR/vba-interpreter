// `LSet a = b` between user-defined types ([MS-VBAL] 5.4.3.10): a copy of the source record's
// memory image into the target's. Only records made of fixed-length strings (nested records
// included) have an image this environment can reproduce; any other field is refused honestly.
import { notSupported, vStr, type Udt, type Value } from '../../runtime/index';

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

/** Spreads `text` over the target's fields in order; returns the characters it used. */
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

/** Copies the image of `source` into `target`, padded with spaces or cut to the target's size. */
export function lsetRecord(target: Udt, source: Value): void {
	const to = image(target);
	const from = source.vt === 36 ? image(source.v) : null;
	if (to === null || from === null) return notSupported('LSet of a user-defined type');
	spread(target, from.slice(0, to.length).padEnd(to.length, ' '), 0);
}
