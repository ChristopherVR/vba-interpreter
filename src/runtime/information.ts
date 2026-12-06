// VBA.Information ([MS-VBAL] 6.1.2.7): TypeName, VarType and the Is* tests.
import { parseDate } from './date-text';
import { VbaRuntimeError } from './errors';
import { DEFAULT_ENV, type VbaEnv } from './session';
import { parseNum } from './numtext';
import { toInt } from './coerce';
import { FALSE, TRUE, MISSING_CODE, VT, vLng, vStr, type Value } from './value';

const NAMES: Readonly<Record<number, string>> = {
	0: 'Empty',
	1: 'Null',
	2: 'Integer',
	3: 'Long',
	4: 'Single',
	5: 'Double',
	6: 'Currency',
	7: 'Date',
	8: 'String',
	10: 'Error',
	11: 'Boolean',
	12: 'Variant',
	14: 'Decimal',
	17: 'Byte',
	20: 'LongLong',
};

/** The type name of a declared element type (for `TypeName` of arrays). */
export const vtName = (vt: number): string =>
	vt === VT.Object ? 'Object' : (NAMES[vt] ?? 'Variant');

/** `TypeName(v)` as a JS string. */
export function typeNameOf(v: Value): string {
	switch (v.vt) {
		case 9:
			return v.v === null ? 'Nothing' : v.v.typeName();
		case 8192:
			return `${v.v.elemVt === VT.UserDefinedType ? 'Variant' : vtName(v.v.elemVt)}()`;
		case 36:
			return v.v.type.name;
		default:
			return NAMES[v.vt] ?? 'Unknown';
	}
}

export const typeName = (v: Value): Value => vStr(typeNameOf(v));

/** `VarType(v)`: arrays add vbArray (8192) to their element type; objects report 9. */
export function varType(v: Value): Value {
	if (v.vt === 8192)
		return vLng(VT.Array + (v.v.elemVt === VT.UserDefinedType ? VT.Variant : v.v.elemVt));
	return vLng(v.vt);
}

export const isArray = (v: Value): Value => (v.vt === 8192 ? TRUE : FALSE);
export const isEmpty = (v: Value): Value => (v.vt === 0 ? TRUE : FALSE);
export const isNull = (v: Value): Value => (v.vt === 1 ? TRUE : FALSE);
export const isError = (v: Value): Value => (v.vt === 10 ? TRUE : FALSE);
export const isObject = (v: Value): Value => (v.vt === 9 ? TRUE : FALSE);
export const isMissing = (v: Value): Value => (v.vt === 10 && v.v === MISSING_CODE ? TRUE : FALSE);

/** `IsNumeric(v)`: numbers, Empty, Booleans and strings that convert to a number. */
export function isNumeric(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	switch (v.vt) {
		case 0:
		case 2:
		case 3:
		case 4:
		case 5:
		case 6:
		case 11:
		case 14:
		case 17:
		case 20:
			return TRUE;
		case 8:
			return parseNum(v.v, env.locale) ? TRUE : FALSE;
		default:
			return FALSE;
	}
}

/** `IsDate(v)`: a Date, or a string that reads as a date or time. */
export function isDate(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	if (v.vt === 7) return TRUE;
	if (v.vt === 8) return parseDate(v.v, env.locale) === undefined ? FALSE : TRUE;
	return FALSE;
}

/** `QBColor(n)`: the RGB value of one of the 16 QuickBASIC colours. */
export function qbColor(color: Value): Value {
	const n = toInt(color);
	const table = [
		0x000000, 0x800000, 0x008000, 0x808000, 0x000080, 0x800080, 0x008080, 0xc0c0c0, 0x808080,
		0xff0000, 0x00ff00, 0xffff00, 0x0000ff, 0xff00ff, 0x00ffff, 0xffffff,
	];
	const c = table[n];
	if (c === undefined) throw new VbaRuntimeError(5);
	return vLng(c);
}

/** `RGB(r, g, b)`: components are clamped to 0..255; the result is &HBBGGRR. */
export function rgb(r: Value, g: Value, b: Value): Value {
	const c = (v: Value): number => {
		const x = toInt(v);
		if (x < 0) throw new VbaRuntimeError(5);
		return Math.min(255, x);
	};
	return vLng(c(r) + c(g) * 256 + c(b) * 65_536);
}
