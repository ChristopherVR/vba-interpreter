// A VBA String is a sequence of bytes. Keep complete UTF-16LE units in .v so text
// operations see normal JS strings. The optional unmatched byte may itself be zero.
import { chargeWork, pollWork, type VbaEnv } from './env';
import { VbaRuntimeError } from './errors';
import { checkStringLength } from './limits';
import { EMPTY_STR, VT, vStr, type VArr, type VStr } from './value';

export function binaryString(text: string, tailByte?: number): VStr {
	if (tailByte !== undefined) return { vt: VT.String, v: text, tailByte };
	return text === '' ? EMPTY_STR : vStr(text);
}

export function byteLength(s: VStr): number {
	return s.v.length * 2 + (s.tailByte === undefined ? 0 : 1);
}

/** Caller ensures 0 <= offset < byteLength(s). */
export function byteAt(s: VStr, offset: number): number {
	if (offset === s.v.length * 2) return s.tailByte!;
	const unit = s.v.charCodeAt(Math.floor(offset / 2));
	return (offset % 2 === 0 ? unit : unit >>> 8) & 0xff;
}

/** Read a byte stream without allocating a second copy of it. */
export function packBytes(size: number, at: (i: number) => number, env: VbaEnv): VStr {
	checkStringLength(Math.ceil(size / 2), env.limits);
	chargeWork(env, size);
	let out = '';
	for (let i = 0; i + 1 < size; i += 2) {
		if (i % 4096 === 0) pollWork(env);
		out += String.fromCharCode(at(i) | (at(i + 1) << 8));
	}
	return binaryString(out, size % 2 ? at(size - 1) : undefined);
}

export function fromByteArray(array: VArr, env: VbaEnv): VStr {
	if (array.v.elemVt !== VT.Byte || array.v.rank > 1) throw new VbaRuntimeError(13);
	const data = array.v.values();
	return packBytes(
		data.length,
		(i) => {
			const value = data[i];
			if (value?.vt !== VT.Byte) throw new VbaRuntimeError(13);
			return value.v;
		},
		env,
	);
}

/** Slice a validated substring in bytes. An odd starting offset shifts every unit. */
export function sliceBytes(s: VStr, start: number, count: number, env: VbaEnv): VStr {
	const size = Math.min(count, byteLength(s) - start);
	if (size <= 0) return EMPTY_STR;
	if (start % 2) return packBytes(size, (i) => byteAt(s, start + i), env);
	chargeWork(env, Math.ceil(size / 2));
	const end = start + size;
	return binaryString(
		s.v.slice(start / 2, Math.floor(end / 2)),
		size % 2 ? byteAt(s, end - 1) : undefined,
	);
}

/** Overwrite at a checked byte offset without changing the target's byte length. */
export function replaceBytes(s: VStr, start: number, size: number, r: VStr, env: VbaEnv): VStr {
	const length = byteLength(s);
	checkStringLength(Math.ceil(length / 2), env.limits);
	if (size === 0) return s;
	const end = start + size;
	if (start % 2 === 0 && size % 2 === 0) {
		chargeWork(env, s.v.length + size);
		return binaryString(
			s.v.slice(0, start / 2) + r.v.slice(0, size / 2) + s.v.slice(end / 2),
			s.tailByte,
		);
	}
	return packBytes(
		length,
		(i) => (i >= start && i < end ? byteAt(r, i - start) : byteAt(s, i)),
		env,
	);
}
