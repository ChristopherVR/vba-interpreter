// Rnd and Randomize ([MS-VBAL] 6.1.2.10.1.6, 6.1.2.10.2.1) with the generator Microsoft documents
// for VBA: a 24-bit linear congruential generator, x' = (x * 1140671485 + 12820163) mod 2^24,
// returning x' / 2^24 as a Single. The same seeds give Office's sequences.
import { scalar, toDbl, toSng } from './coerce';
import { given, type VbaSession } from './session';
import { vSng, type Value } from './value';

const MASK = 0xff_ffff;
const SCALE = 0x100_0000;

/** The next seed: (seed * 1140671485 + 12820163) mod 2^24, exactly. */
export function nextSeed(seed: number): number {
	// Split the multiplier so every product stays below 2^53.
	const lo = (seed * (1_140_671_485 & 0xfff)) % SCALE;
	const hi = ((seed * (1_140_671_485 >>> 12)) % SCALE) * 0x1000;
	return (lo + hi + 12_820_163) % SCALE;
}

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
const f64 = new Float64Array(1);
const u32x2 = new Uint32Array(f64.buffer);
const littleEndian = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** `Rnd([number])`: a Single in [0, 1). */
export function rnd(s: VbaSession, number?: Value): Value {
	const state = s.rnd;
	let n = 1;
	if (given(number)) {
		const v = scalar(number);
		n = toSng(v, s.locale);
	}
	if (n < 0) {
		f32[0] = n;
		const bits = u32[0] as number;
		state.seed = (bits + (bits >>> 24)) & MASK;
	}
	if (n !== 0) state.seed = nextSeed(state.seed);
	state.last = state.seed / SCALE;
	return vSng(state.seed / SCALE);
}

/**
 * `Randomize [number]`: mixes the high 32 bits of the Double into the middle 16 bits of the seed.
 * Without a number the session clock's `Timer` value is used.
 */
export function randomize(s: VbaSession, number?: Value): void {
	let x: number;
	if (given(number) && scalar(number).vt !== 0) x = toDbl(number, s.locale);
	else {
		const c = s.clock();
		const ms =
			((c.getHours() * 60 + c.getMinutes()) * 60 + c.getSeconds()) * 1000 + c.getMilliseconds();
		x = Math.fround(Math.floor(ms / 10) / 100);
	}
	f64[0] = x;
	const high = u32x2[littleEndian ? 1 : 0] as number;
	const mixed = ((high & 0xffff) ^ (high >>> 16)) << 8;
	s.rnd.seed = ((s.rnd.seed & 0xff) | mixed) & MASK;
}
