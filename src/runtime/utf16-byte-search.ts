import { chargeWork, pollWork, type VbaEnv } from './env';
import { checkArraySize, checkStringLength } from './limits';

function byteAt(text: string, offset: number): number {
	const unit = text.charCodeAt(Math.floor(offset / 2));
	return (offset % 2 === 0 ? unit : unit >>> 8) & 0xff;
}

/** Search the virtual UTF-16LE byte streams without allocating either stream. */
export function indexOfUtf16LeBytes(
	text: string,
	pattern: string,
	start: number,
	env: VbaEnv,
): number {
	const end = text.length * 2;
	const size = pattern.length * 2;
	if (size > end - start) return -1;
	checkStringLength(text.length, env.limits);
	checkStringLength(pattern.length, env.limits);
	checkArraySize(size, 1, env.limits);
	chargeWork(env, end - start + size);
	const prefix = new Uint32Array(size);
	// Prefix fallback keeps overlapping matches linear in the input and pattern sizes.
	for (let i = 1, matched = 0; i < size; i++) {
		if (i % 4096 === 0) pollWork(env);
		const byte = byteAt(pattern, i);
		while (matched && byteAt(pattern, matched) !== byte) matched = prefix[matched - 1]!;
		if (byteAt(pattern, matched) === byte) matched++;
		prefix[i] = matched;
	}
	for (let i = start, matched = 0; i < end; i++) {
		if (i % 4096 === 0) pollWork(env);
		const byte = byteAt(text, i);
		while (matched && byteAt(pattern, matched) !== byte) matched = prefix[matched - 1]!;
		if (byteAt(pattern, matched) !== byte) continue;
		if (++matched === size) return i - size + 1;
	}
	return -1;
}
