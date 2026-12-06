// `LSet a = b` between user-defined types ([MS-VBAL] 5.4.3.10): a copy of the source record's
// memory image into the target's. Only records made of fixed-length strings (nested records
// included) have an image this runtime can reproduce; any other field is refused honestly (445).
// Moved here from the interpreter so every executor shares it.
import { notSupported } from './errors';
import type { Udt } from './udt';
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
export function lsetRecord(target: Udt, source: Value): void {
	const to = image(target);
	const from = source.vt === 36 ? image(source.v) : null;
	if (to === null || from === null) return notSupported('LSet of a user-defined type');
	spread(target, from.slice(0, to.length).padEnd(to.length, ' '), 0);
}
