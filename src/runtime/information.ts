// VBA.Information ([MS-VBAL] 6.1.2.7): TypeName, VarType and the Is* tests.
import { parseDate } from './date-text';
import { VbaRuntimeError } from './errors';
import { currentYear, DEFAULT_ENV, type VbaEnv } from './env';
import { parseNum, parsesAsDouble } from './numparse';
import { inspected } from './scalar';
import { toInt, toLng } from './coerce';
import { FALSE, TRUE, MISSING_CODE, VT, vInt, vLng, vStr, type Value } from './value';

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

/** VBA's `TypeName` function: the type name of a value as a String (see {@link typeNameOf}). */
export const typeName = (v: Value): Value => vStr(typeNameOf(v));

/**
 * `VarType(v)`: arrays add vbArray (8192) to their element type. An object reports its default
 * member's type (a Range holding 5 is 5, an empty one 0); one without a default member reports 9.
 */
export function varType(v: Value): Value {
	v = inspected(v);
	if (v.vt === 8192)
		return vLng(VT.Array + (v.v.elemVt === VT.UserDefinedType ? VT.Variant : v.v.elemVt));
	return vLng(v.vt);
}

/**
 * VBA's `IsArray` function, as a Boolean value. IsArray, IsEmpty, IsNull, IsError, IsNumeric and
 * IsDate read an object's default member, as Office does (`IsEmpty(Range("A1"))` tests the
 * cell); TypeName and IsObject see the object itself.
 */
export const isArray = (v: Value): Value => (inspected(v).vt === 8192 ? TRUE : FALSE);
/** VBA's `IsEmpty` function, as a Boolean value; reads an object's default member. */
export const isEmpty = (v: Value): Value => (inspected(v).vt === 0 ? TRUE : FALSE);
/** VBA's `IsNull` function, as a Boolean value; reads an object's default member. */
export const isNull = (v: Value): Value => (inspected(v).vt === 1 ? TRUE : FALSE);
/** VBA's `IsError` function, as a Boolean value; reads an object's default member. */
export const isError = (v: Value): Value => (inspected(v).vt === 10 ? TRUE : FALSE);
/** VBA's `IsObject` function: True for an object reference, `Nothing` included. */
export const isObject = (v: Value): Value => (v.vt === 9 ? TRUE : FALSE);
/** VBA's `IsMissing` function: True for the value of an omitted optional Variant argument. */
export const isMissing = (v: Value): Value => (v.vt === 10 && v.v === MISSING_CODE ? TRUE : FALSE);

/** `IsNumeric(v)`: numbers, Empty, Booleans and strings that convert to a number. */
export function isNumeric(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	v = inspected(v);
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
			return parsesAsDouble(parseNum(v.v, env.locale)) ? TRUE : FALSE;
		default:
			return FALSE;
	}
}

/** `IsDate(v)`: a Date, or a string that reads as a date or time. */
export function isDate(v: Value, env: VbaEnv = DEFAULT_ENV): Value {
	v = inspected(v);
	if (v.vt === 7) return TRUE;
	if (v.vt === 8) return parseDate(v.v, env.locale, currentYear(env)) === undefined ? FALSE : TRUE;
	return FALSE;
}

/** `QBColor(n)`: the RGB value of one of the 16 QuickBASIC colours. */
export function qbColor(color: Value, env: VbaEnv = DEFAULT_ENV): Value {
	const n = toInt(color, env);
	const table = [
		0x000000, 0x800000, 0x008000, 0x808000, 0x000080, 0x800080, 0x008080, 0xc0c0c0, 0x808080,
		0xff0000, 0x00ff00, 0xffff00, 0x0000ff, 0xff00ff, 0x00ffff, 0xffffff,
	];
	const c = table[n];
	if (c === undefined) throw new VbaRuntimeError(5);
	return vLng(c);
}

/** `RGB(r, g, b)`: nonnegative Integer components saturate at 255; the result is &HBBGGRR. */
export function rgb(r: Value, g: Value, b: Value, env: VbaEnv = DEFAULT_ENV): Value {
	// Coerce all three channels right to left before validating their signs.
	const blue = toInt(b, env);
	const green = toInt(g, env);
	const red = toInt(r, env);
	if (blue < 0 || green < 0 || red < 0) throw new VbaRuntimeError(5);
	const channel = (n: number): number => Math.min(255, n);
	return vLng((channel(blue) << 16) | (channel(green) << 8) | channel(red));
}

// Plain Basic stores red in the high byte of a 24-bit color. These functions
// are selected by the module's binding, never by changing a session setting.
function component(v: Value, env: VbaEnv): number {
	const n = toLng(v, env);
	if (n < 0 || n > 255) throw new VbaRuntimeError(5);
	return n;
}

/** Plain Basic RGB(red, green, blue), returning a Long in &HRRGGBB order. */
export function basicRgb(r: Value, g: Value, b: Value, env: VbaEnv = DEFAULT_ENV): Value {
	return vLng((component(r, env) << 16) | (component(g, env) << 8) | component(b, env));
}

/** Plain Basic Red(colorNumber), returning an Integer. */
export function basicRed(color: Value, env: VbaEnv = DEFAULT_ENV): Value {
	return vInt((toLng(color, env) >>> 16) & 255);
}

/** Plain Basic Green(color), returning an Integer. */
export function basicGreen(color: Value, env: VbaEnv = DEFAULT_ENV): Value {
	return vInt((toLng(color, env) >>> 8) & 255);
}

/** Plain Basic Blue(color), returning an Integer. */
export function basicBlue(color: Value, env: VbaEnv = DEFAULT_ENV): Value {
	return vInt(toLng(color, env) & 255);
}
