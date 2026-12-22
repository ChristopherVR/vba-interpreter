// Debugger snapshots contain copies of primitives only. Never read a Ref, dispatch a
// default member, enumerate a value or initialise an As New variable to inspect it.
import type { VbaStackFrame } from '../exec/contract';
import { NOTHING, Udt, VbaArray, typeNameOf, type Ref, type Value } from '../runtime/index';
import type { Frame } from './frame';
import { ClassInstance } from './objects/class-instance';
import { InterfaceView } from './objects/interface-view';
import { ParamArrayCell } from './param-array';
import { ElementRef, FieldRef, FixedStringCell, ScalarCell, VariantCell } from './storage';

const LIMITS = { frames: 32, slots: 32, name: 128, text: 256, members: 100 } as const;

export interface DebugLocal {
	readonly name: string;
	/** VBA VarType. Date is a serial number, wide integers and decimals are exact text. */
	readonly vt: number;
	readonly value: number | string | boolean | null;
	readonly truncated?: true;
	/** Last byte of an odd-length binary string. */
	readonly tailByte?: number;
}

/** A value of a paused program: its text or number, or one level of a container's members. */
export interface DebugValue {
	/** VBA VarType; an array has 8192 added to its element's. */
	readonly vt: number;
	readonly typeName: string;
	/** As in {@link DebugLocal}; null for objects, arrays and records. */
	readonly value: DebugLocal['value'];
	readonly truncated?: true;
	readonly tailByte?: number;
	/** The elements of an array, the fields of a record or of an object of a class module. */
	readonly members?: readonly DebugMember[];
	readonly membersTruncated?: true;
}

/** A named {@link DebugValue}: a variable, a field, or an element (`(1, 2)`). */
export interface DebugMember extends DebugValue {
	readonly name: string;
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
	return primitive(name, field(cell, 'value'));
}

function primitive(name: string, data: unknown): DebugLocal | undefined {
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

const OPAQUE = { vt: 9, typeName: 'Object', value: null } as const;

/** The variable's value without reading it as a program would: As New stays Nothing. */
const stored = (cell: Ref | undefined | { value: Value }): Value =>
	(cell && (field(cell, 'value') as Value | undefined)) ?? cellValue(cell);

function cellValue(cell: unknown): Value {
	if (cell instanceof FieldRef) return cell.udt.values[cell.index] ?? NOTHING;
	return cell instanceof ElementRef || cell instanceof ParamArrayCell ? cell.get() : NOTHING;
}

/** Describes a stored value with one level of members. Runs no program or host code. */
export function describe(cell: Ref | undefined | { value: Value }, depth = 1): DebugValue {
	const v = stored(cell);
	const simple = primitive('', v);
	if (simple) {
		const { name, ...rest } = simple;
		void name;
		return Object.freeze({ ...rest, typeName: typeNameOf(v) });
	}
	const data: unknown = 'v' in v ? v.v : null;
	if (v.vt === 9) {
		const o = data instanceof InterfaceView ? data.instance : data;
		if (o === null) return Object.freeze({ ...OPAQUE, typeName: 'Nothing' });
		if (!(o instanceof ClassInstance)) return OPAQUE;
		const all = o.module.variables;
		const at = (i: number) => (all[i] as { name: string }).name;
		return container({ vt: 9, typeName: o.module.name }, all.length, depth, at, (i) => o.vars[i]);
	}
	if (data instanceof VbaArray) {
		// The elements may stand for a caller's variables: values() reads those.
		const values = data.values();
		const head = { vt: 8192 + data.elemVt, typeName: typeNameOf(v) };
		const at = (i: number) => `(${indices(data, i).join(', ')})`;
		return container(head, values.length, depth, at, (i) => ({ value: values[i] as Value }));
	}
	if (data instanceof Udt) {
		const { fields, name } = data.type;
		const at = (i: number) => (fields[i] as { name: string }).name;
		const head = { vt: 36, typeName: name };
		return container(head, fields.length, depth, at, (i) => ({ value: data.values[i] as Value }));
	}
	return OPAQUE;
}

function container(
	head: { vt: number; typeName: string },
	count: number,
	depth: number,
	name: (i: number) => string,
	cell: (i: number) => Ref | undefined | { value: Value },
): DebugValue {
	if (depth === 0) return Object.freeze({ ...head, value: null });
	const members: DebugMember[] = [];
	for (let i = 0; i < Math.min(count, LIMITS.members); i++)
		members.push(Object.freeze({ name: name(i), ...describe(cell(i), depth - 1) }));
	return Object.freeze({
		...head,
		value: null,
		members: Object.freeze(members),
		...(count > LIMITS.members ? { membersTruncated: true as const } : {}),
	});
}

/** The subscripts of the element at a storage offset (the first varies fastest). */
function indices(a: VbaArray, offset: number): number[] {
	return a.bounds.map((b) => {
		const size = b.hi - b.lo + 1;
		const index = b.lo + (offset % size);
		offset = Math.floor(offset / size);
		return index;
	});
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
