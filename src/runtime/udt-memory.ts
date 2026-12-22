import type { VbaArray } from './array';
import { chargeWork, WORK_REPORT_MIN, type VbaEnv } from './env';
import { notSupported, VbaRuntimeError } from './errors';
import type { Udt, UdtField } from './udt';
import { VT, type Value } from './value';

interface Layout {
	readonly bytes: number;
	readonly alignment: number;
}

const pointer = { bytes: 8, alignment: 8 };
const maxLayoutDepth = 128;
const align = (bytes: number, unit: number): number => Math.ceil(bytes / unit) * unit;

function scalarStorage(vt: number): Layout {
	switch (vt) {
		case VT.Byte:
			return { bytes: 1, alignment: 1 };
		case VT.Integer:
		case VT.Boolean:
			return { bytes: 2, alignment: 2 };
		case VT.Long:
		case VT.Single:
			return { bytes: 4, alignment: 4 };
		case VT.Double:
		case VT.Currency:
		case VT.Date:
		case VT.LongLong:
		case VT.String:
		case VT.Object:
			return pointer;
		case VT.Variant:
			return { bytes: 24, alignment: 8 };
		default:
			return notSupported('LenB of this user-defined field type');
	}
}

function fixedStringStorage(length: number): Layout {
	return { bytes: length * 2, alignment: 1 };
}

/** In-memory record size in the Windows 64-bit Office layout. Unlike Len, no file bytes are encoded. */
export function udtMemoryBytes(root: Udt, env: VbaEnv): number {
	let fields = 0;
	const visit = (record: Udt, depth: number): Layout => {
		if (depth > Math.min(maxLayoutDepth, env.limits.maxCallDepth)) throw new VbaRuntimeError(28);
		let bytes = 0;
		let alignment = 1;
		for (const [i, field] of record.type.fields.entries()) {
			if (++fields > env.limits.maxIterations) throw new VbaRuntimeError(7);
			if (fields % WORK_REPORT_MIN === 0) chargeWork(env, WORK_REPORT_MIN);
			const layout = fieldStorage(field, record.values[i], depth);
			bytes = align(bytes, layout.alignment) + layout.bytes;
			alignment = Math.max(alignment, layout.alignment);
			if (bytes > 0x7fffffff) throw new VbaRuntimeError(6);
		}
		return { bytes: align(bytes, alignment), alignment };
	};
	const arrayStorage = (array: VbaArray, depth: number): Layout => {
		if (!array.fixed) return pointer;
		const values = array.values();
		const first = values[0];
		const element =
			array.fixedStringLength !== undefined
				? fixedStringStorage(array.fixedStringLength)
				: array.elemVt === VT.UserDefinedType && first?.vt === VT.UserDefinedType
					? visit(first.v, depth + 1)
					: scalarStorage(array.elemVt);
		return { bytes: values.length * element.bytes, alignment: element.alignment };
	};
	const fieldStorage = (field: UdtField, value: Value | undefined, depth: number): Layout => {
		if (field.vt === VT.String && field.fixedLength !== undefined) {
			return fixedStringStorage(field.fixedLength);
		}
		if (field.vt === VT.UserDefinedType && value?.vt === VT.UserDefinedType) {
			return visit(value.v, depth + 1);
		}
		if (field.vt === VT.Array && value?.vt === VT.Array) return arrayStorage(value.v, depth);
		return scalarStorage(field.vt);
	};
	const { bytes } = visit(root, 0);
	if (bytes > 0x7fffffff) throw new VbaRuntimeError(6);
	return bytes;
}
