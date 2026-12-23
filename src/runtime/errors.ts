// VBA runtime errors ([MS-VBAL] 6.1.3.2). The standard numbers and their messages are those Excel
// has one for; every other number of Microsoft's "Trappable errors" reference is
// application-defined there. Every error the runtime raises is a `VbaRuntimeError`
// carrying the VBA error number, so `On Error` handlers in either executor can trap it.

const MESSAGES: Readonly<Record<number, string>> = {
	3: 'Return without GoSub',
	5: 'Invalid procedure call or argument',
	6: 'Overflow',
	7: 'Out of memory',
	9: 'Subscript out of range',
	10: 'This array is fixed or temporarily locked',
	11: 'Division by zero',
	13: 'Type mismatch',
	14: 'Out of string space',
	16: 'Expression too complex',
	17: "Can't perform requested operation",
	18: 'User interrupt occurred',
	20: 'Resume without error',
	28: 'Out of stack space',
	35: 'Sub or Function not defined',
	47: 'Too many DLL application clients',
	48: 'Error in loading DLL',
	49: 'Bad DLL calling convention',
	51: 'Internal error',
	52: 'Bad file name or number',
	53: 'File not found',
	54: 'Bad file mode',
	55: 'File already open',
	57: 'Device I/O error',
	58: 'File already exists',
	59: 'Bad record length',
	61: 'Disk full',
	62: 'Input past end of file',
	63: 'Bad record number',
	67: 'Too many files',
	68: 'Device unavailable',
	70: 'Permission denied',
	71: 'Disk not ready',
	74: "Can't rename with different drive",
	75: 'Path/File access error',
	76: 'Path not found',
	91: 'Object variable or With block variable not set',
	92: 'For loop not initialized',
	93: 'Invalid pattern string',
	94: 'Invalid use of Null',
	96: 'Unable to sink events of object because the object is already firing events to the maximum number of event receivers that it supports',
	97: 'Can not call friend function on object which is not an instance of defining class',
	98: 'A property or method call cannot include a reference to a private object, either as an argument or as a return value',
	321: 'Invalid file format',
	322: "Can't create necessary temporary file",
	325: 'Invalid format in resource file',
	380: 'Invalid property value',
	381: 'Invalid property array index',
	382: 'Set not supported at runtime',
	383: 'Set not supported (read-only property)',
	385: 'Need property array index',
	387: 'Set not permitted',
	393: 'Get not supported at runtime',
	394: 'Get not supported (write-only property)',
	422: 'Property not found',
	423: 'Property or method not found',
	424: 'Object required',
	429: "ActiveX component can't create object",
	430: 'Class does not support Automation or does not support expected interface',
	432: 'File name or class name not found during Automation operation',
	438: "Object doesn't support this property or method",
	440: 'Automation error',
	442: 'Connection to type library or object library for remote process has been lost. Press OK for dialog to remove reference.',
	443: 'Automation object does not have a default value',
	445: "Object doesn't support this action",
	446: "Object doesn't support named arguments",
	447: "Object doesn't support current locale setting",
	448: 'Named argument not found',
	449: 'Argument not optional',
	450: 'Wrong number of arguments or invalid property assignment',
	451: 'Property let procedure not defined and property get procedure did not return an object',
	452: 'Invalid ordinal',
	453: 'Specified DLL function not found',
	454: 'Code resource not found',
	455: 'Code resource lock error',
	457: 'This key is already associated with an element of this collection',
	458: 'Variable uses an Automation type not supported in Visual Basic',
	459: 'Object or class does not support the set of events',
	460: 'Invalid clipboard format',
	461: 'Method or data member not found',
	462: 'The remote server machine does not exist or is unavailable',
	463: 'Class not registered on local machine',
	481: 'Invalid picture',
	482: 'Printer error',
	735: "Can't save file to TEMP",
	744: 'Search text not found',
	746: 'Replacements too long',
};

/** The message for a user or application error number with no standard message. */
export const APP_DEFINED = 'Application-defined or object-defined error';

/** The standard message for a VBA error number, or the application-defined text. */
export function errorMessage(n: number): string {
	if (n === 0) return '';
	return MESSAGES[n] ?? APP_DEFINED;
}

/** `Err.HelpFile` of Visual Basic's own errors, where English 64-bit Office installs it. */
export const HELP_FILE =
	'C:\\Program Files\\Common Files\\Microsoft Shared\\VBA\\VBA7.1\\1033\\VbLR6.chm';

/**
 * The `Err.HelpContext` Visual Basic gives an error that names none, as Excel does: the topic of
 * its number, of "Automation error" for an HRESULT, or of "Application-defined or object-defined
 * error" for a number without a message of its own, unless the program described the error.
 */
export function helpContextOf(n: number, description: string): number {
	if (n < 0) return 1_000_440;
	return 1_000_000 + (n in MESSAGES || description !== APP_DEFINED ? n : 95);
}

/** True when `n` has a standard VBA message (it is one of the trappable runtime errors). */
export const isStandardError = (n: number): boolean => n in MESSAGES;

/** A trappable VBA runtime error. `On Error` handlers catch these. */
export class VbaRuntimeError extends Error {
	/** Always `'VbaRuntimeError'`. */
	override readonly name = 'VbaRuntimeError';
	/** The VBA error number (`Err.Number`); negative for an HRESULT. */
	readonly number: number;
	/** `Err.Description`: the given text, or the standard message for the number. */
	readonly description: string;
	/** `Err.Source`; empty when not given. */
	readonly source: string;
	/** `Err.HelpFile`; empty when not given (`Err` then has Visual Basic's own). */
	readonly helpFile: string;
	/** `Err.HelpContext`; 0 when not given. */
	readonly helpContext: number;

	constructor(number: number, description?: string, source = '', helpFile = '', helpContext = 0) {
		const text = description ?? errorMessage(number);
		super(`Run-time error '${number}': ${text}`);
		this.number = number;
		this.description = text;
		this.source = source;
		this.helpFile = helpFile;
		this.helpContext = helpContext;
	}
}

/**
 * An error `On Error` must never trap: the host stopped the run (time, step or memory limit, user
 * cancel, `End`). Executors let it propagate to the top and report it.
 */
export class VbaAbort extends Error {
	/** Always `'VbaAbort'`. */
	override readonly name = 'VbaAbort';
	constructor(
		/**
		 * `end` the End statement, `limit` a resource limit, `cancel` the host cancelled, `internal`
		 * an executor contract was broken (an asynchronous host reached a synchronous path).
		 */
		readonly reason: 'end' | 'limit' | 'cancel' | 'internal',
		message: string = reason,
	) {
		super(message);
	}
}

/** Builds a runtime error with the standard message. Executors `throw vbaError(n)`. */
export const vbaError = (n: number, description?: string): VbaRuntimeError =>
	new VbaRuntimeError(n, description);

/** Raises a runtime error. Typed `never` so it can end an expression. */
export function raise(n: number, description?: string): never {
	throw new VbaRuntimeError(n, description);
}

/**
 * Error 445 for a feature this environment does not provide (`Shell`, `Declare`, external COM
 * servers). The description names the feature, so the gap is reported honestly.
 */
export function notSupported(feature: string): never {
	throw new VbaRuntimeError(445, `${feature} is not supported in this environment`);
}

/**
 * Converts anything thrown inside user code to the error `On Error` sees. A JS stack overflow
 * becomes error 28; any other non-VBA error becomes error 51 (Internal error) with its message.
 * `VbaAbort` is returned unchanged; callers must rethrow it (`isTrappable` is false).
 */
export function toVbaError(e: unknown): VbaRuntimeError | VbaAbort {
	if (e instanceof VbaRuntimeError || e instanceof VbaAbort) return e;
	if (e instanceof RangeError && /call stack/i.test(e.message)) return new VbaRuntimeError(28);
	const message = e instanceof Error ? e.message : String(e);
	return new VbaRuntimeError(51, `Internal error: ${message}`);
}

/** False for host aborts, which `On Error` must not catch. */
export const isTrappable = (e: unknown): boolean => !(e instanceof VbaAbort);
