// Negative error numbers are COM HRESULTs. Err.Raise turns the ones with a VBA equivalent into that
// number (Err.Raise &H80070057 gives error 5, and an HRESULT of the VBA facility, &H800A0000 + n,
// gives n); any other keeps its number and reads "Automation error", followed on the next line by
// the system's text for the few HRESULTs observed in Office (office-capture/expected/errors.json).

/** HRESULTs Err.Raise reports as a VBA error number. */
const TO_VBA: ReadonlyMap<number, number> = new Map([
	[0x80070057, 5], // E_INVALIDARG
	[0x8007000e, 7], // E_OUTOFMEMORY
	[0x80020005, 13], // DISP_E_TYPEMISMATCH
	[0x8002000a, 6], // DISP_E_OVERFLOW
	[0x8002000b, 9], // DISP_E_BADINDEX
	[0x80020012, 11], // DISP_E_DIVBYZERO
	[0x80020004, 448], // DISP_E_PARAMNOTFOUND
	[0x80020006, 438], // DISP_E_UNKNOWNNAME
	[0x80020003, 438], // DISP_E_MEMBERNOTFOUND
	[0x80004001, 445], // E_NOTIMPL
	[0x80004002, 430], // E_NOINTERFACE
	[0x80070005, 70], // E_ACCESSDENIED
]);

/** The system text Office appends to "Automation error" for these HRESULTs. */
const SYSTEM_TEXT: ReadonlyMap<number, string> = new Map([
	[0x80004005, 'Unspecified error'],
	[0x80040000, 'Invalid OLEVERB structure'],
	[0x80040001, 'Invalid advise flags'],
	[0x80040002, "Can't enumerate any more, because the associated data is missing"],
	[0x80040100, 'Trying to revoke a drop target that has not been registered'],
	[0x800401ff, 'Object has been released'],
	[0x80070002, 'The system cannot find the file specified.'],
]);

const unsigned = (n: number): number => n >>> 0;

/** The number Err.Raise reports for an error number: an HRESULT's VBA equivalent, else itself. */
export function vbaNumberOf(n: number): number {
	if (n >= 0) return n;
	const h = unsigned(n);
	const mapped = TO_VBA.get(h);
	if (mapped !== undefined) return mapped;
	if ((h & 0xffff0000) >>> 0 === 0x800a0000 && (h & 0xffff) !== 0) return h & 0xffff;
	return n;
}

/** The description of a negative (HRESULT) error number. */
export function automationMessage(n: number): string {
	const text = SYSTEM_TEXT.get(unsigned(n));
	return text ? `Automation error\n${text} ` : 'Automation error';
}
