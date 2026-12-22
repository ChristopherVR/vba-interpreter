// The result a host gives for a `Declare`d function. A converted value is valid by construction; a
// value that already carries the declared type's tag is checked here, so a mistake in the host's
// function cannot put, say, 1E+20 or NaN in a Long.
import { VT, VbaRuntimeError, type Value } from '../../runtime/index';

const WHOLE: Readonly<Record<number, readonly [number, number]>> = {
	[VT.Integer]: [-32_768, 32_767],
	[VT.Long]: [-2_147_483_648, 2_147_483_647],
	[VT.Byte]: [0, 255],
};
const INT64 = 2n ** 63n;

const PAYLOADS: Readonly<Record<number, string>> = {
	[VT.Integer]: 'number',
	[VT.Long]: 'number',
	[VT.Byte]: 'number',
	[VT.Single]: 'number',
	[VT.Double]: 'number',
	[VT.Date]: 'number',
	[VT.Error]: 'number',
	[VT.String]: 'string',
	[VT.Boolean]: 'boolean',
	[VT.Currency]: 'bigint',
	[VT.LongLong]: 'bigint',
	[VT.Decimal]: 'bigint',
};

/** `v` when its payload fits its tag; else error 13, or 6 for a number out of range. */
export function checkedResult(v: Value): Value {
	const payload = (v as { readonly v?: unknown }).v;
	const wanted = PAYLOADS[v.vt];
	if (wanted === undefined) return v;
	if (typeof payload !== wanted) throw new VbaRuntimeError(13);
	const range = WHOLE[v.vt];
	if (range && typeof payload === 'number') {
		if (Number.isNaN(payload)) throw new VbaRuntimeError(13);
		if (payload < range[0] || payload > range[1]) throw new VbaRuntimeError(6);
		if (!Number.isInteger(payload)) throw new VbaRuntimeError(13);
	}
	if ((v.vt === VT.Currency || v.vt === VT.LongLong) && typeof payload === 'bigint')
		if (payload < -INT64 || payload >= INT64) throw new VbaRuntimeError(6);
	return v;
}
