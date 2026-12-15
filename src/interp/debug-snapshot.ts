// Debugger snapshots contain copies of primitives only. Never read a Ref, dispatch a
// default member, enumerate a value or initialise an As New variable to inspect it.
import type { VbaStackFrame } from '../exec/contract';
import type { Ref } from '../runtime/index';
import type { Frame } from './frame';
import { FixedStringCell, ScalarCell, VariantCell } from './storage';

const LIMITS = { frames: 32, slots: 32, name: 128, text: 256 } as const;

export interface DebugLocal {
	readonly name: string;
	/** VBA VarType. Date is a serial number, wide integers and decimals are exact text. */
	readonly vt: number;
	readonly value: number | string | boolean | null;
	readonly truncated?: true;
	/** Last byte of an odd-length binary string. */
	readonly tailByte?: number;
}

export interface DebugFrame extends VbaStackFrame {
	readonly locals: readonly DebugLocal[];
	readonly localsTruncated?: true;
}

export interface DebugPause {
	readonly reason: 'entry' | 'breakpoint' | 'pause' | 'step' | 'stop' | 'assert';
	/** Innermost frame first. */
	readonly stack: readonly DebugFrame[];
	readonly stackTruncated?: true;
	/** A synchronous-only call requires the command immediately. */
	readonly synchronous?: true;
	/** Original location when a synchronous-only pause was deferred to its caller. */
	readonly deferredFrom?: VbaStackFrame;
}

export interface ActiveFrame {
	readonly frame: Frame;
	pc: number;
}

export function location({ frame, pc }: ActiveFrame): VbaStackFrame {
	const p = frame.code.bound;
	const instr = frame.code.code[pc];
	return Object.freeze({
		module: p.module.name.slice(0, LIMITS.name),
		procedure: p.name.slice(0, LIMITS.name),
		line: instr?.line ?? 0,
		column: instr?.column ?? 0,
	});
}

// Even a Variant cell may hold a value supplied by a host. Only take own data properties.
const field = (o: object, k: string): unknown => Object.getOwnPropertyDescriptor(o, k)?.value;

function local(name: string, cell: Ref | undefined): DebugLocal | undefined {
	if (!(
		cell instanceof ScalarCell ||
		cell instanceof FixedStringCell ||
		cell instanceof VariantCell
	))
		return;
	const data = field(cell, 'value');
	if (!data || typeof data !== 'object') return;
	const vt = field(data, 'vt');
	if (typeof vt !== 'number') return;
	const v = field(data, 'v');
	switch (vt) {
		case 0:
		case 1:
			return { name, vt, value: null };
		case 2:
		case 3:
		case 4:
		case 5:
		case 7:
		case 10:
		case 17:
			return typeof v === 'number' ? { name, vt, value: v } : undefined;
		case 11:
			return typeof v === 'boolean' ? { name, vt, value: v } : undefined;
		case 8: {
			if (typeof v !== 'string') return;
			if (v.length > LIMITS.text)
				return { name, vt, value: v.slice(0, LIMITS.text), truncated: true };
			const tail = field(data, 'tailByte');
			return { name, vt, value: v, ...(typeof tail === 'number' ? { tailByte: tail } : {}) };
		}
		case 6:
		case 14:
		case 20: {
			if (typeof v !== 'bigint' || v <= -(1n << 96n) || v >= 1n << 96n) return;
			const scale = vt === 14 ? field(data, 's') : vt === 6 ? 4 : 0;
			if (typeof scale !== 'number' || !Number.isInteger(scale) || scale < 0 || scale > 28) return;
			const digits = (v < 0n ? -v : v).toString().padStart(scale + 1, '0');
			const text = scale ? digits.slice(0, -scale) + '.' + digits.slice(-scale) : digits;
			return { name, vt, value: (v < 0n ? '-' : '') + text };
		}
	}
}

function inspect(active: ActiveFrame): DebugFrame {
	const f = active.frame;
	const p = f.code.bound;
	const out: DebugLocal[] = [];
	let remaining: number = LIMITS.slots;
	for (const group of [p.params, p.result ? [p.result] : [], p.locals, p.statics]) {
		const cells = group === p.statics ? f.statics : f.slots;
		for (const symbol of group) {
			if (remaining-- <= 0)
				return Object.freeze({
					...location(active),
					locals: Object.freeze(out),
					localsTruncated: true,
				});
			const value = local(symbol.name.slice(0, LIMITS.name), cells[symbol.slot]);
			if (value) out.push(Object.freeze(value));
		}
	}
	return Object.freeze({ ...location(active), locals: Object.freeze(out) });
}

export function snapshot(
	stack: readonly ActiveFrame[],
	reason: DebugPause['reason'],
	synchronous: boolean,
	deferredFrom?: VbaStackFrame,
): DebugPause {
	return Object.freeze({
		reason,
		stack: Object.freeze(stack.slice(-LIMITS.frames).reverse().map(inspect)),
		...(stack.length > LIMITS.frames ? { stackTruncated: true as const } : {}),
		...(synchronous ? { synchronous: true as const } : {}),
		...(deferredFrom ? { deferredFrom } : {}),
	});
}
