// The sequential file statements: Print #, Write #, Input #, Line Input # and the Input function.
// Text is ANSI (Windows-1252 by default) and lines end in CR LF, as Office writes them.
import { ansiChar } from '../ansi';
import { packBytes } from '../binary-string';
import { scalar, toStr } from '../coerce';
import { checkDate, dateParts } from '../date-serial';
import { parseDate } from '../date-text';
import { printLine, type PrintPart } from '../debug';
import { chargeWork, currentYear, DEFAULT_ENV, pollWork } from '../env';
import { dbcsTable, isDbcs, isLead } from '../dbcs';
import { VbaRuntimeError } from '../errors';
import { checkStringLength } from '../limits';
import type { VbaSession } from '../session';
import { val } from '../conversion';
import {
	EMPTY,
	errorNumber,
	NULL,
	vBool,
	vCur,
	vDate,
	vDbl,
	vDec,
	vErr,
	vInt,
	vLng,
	vStr,
	type Value,
} from '../value';
import type { OpenFile } from './table';

const CR = 13;
const LF = 10;
const CRLF = '\r\n';

/** A file open for Print # and Write #: Output or Append, else error 54 (Bad file mode). */
function output(s: VbaSession, n: number): OpenFile {
	const f = s.files.file(n);
	if (f.mode !== 'Output' && f.mode !== 'Append') throw new VbaRuntimeError(54);
	return f;
}

/** A file open for Input #, Line Input # and Input(): Input or Binary, else error 54. */
function input(s: VbaSession, n: number): OpenFile {
	const f = s.files.file(n);
	if (f.mode !== 'Input' && f.mode !== 'Binary') throw new VbaRuntimeError(54);
	return f;
}

/** `Print #n, items`: Debug.Print's layout, continuing the column an open line left. */
export function filePrint(s: VbaSession, n: number, parts: readonly PrintPart[]): void {
	const f = output(s, n);
	const { text, newline } = printLine(parts, s, f.column, f.width);
	f.writeText(newline ? text + CRLF : text, s);
}

/** One `Write #` item: strings quoted (inner quotes doubled), numbers with a period, the rest between `#`s. */
export function writeItem(v: Value): string {
	v = scalar(v);
	switch (v.vt) {
		case 0:
			return '';
		case 1:
			return '#NULL#';
		case 8:
			return `"${v.v.replaceAll('"', '""')}"`;
		case 10:
			return `#ERROR ${errorNumber(v)}#`;
		case 11:
			return v.v ? '#TRUE#' : '#FALSE#';
		case 7: {
			const p = dateParts(checkDate(v.v));
			const pad = (x: number, w = 2) => String(x).padStart(w, '0');
			const day = `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}`;
			const time = `${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}`;
			// A time alone is written with its date, 1899-12-30 (Excel).
			return v.v === Math.trunc(v.v) ? `#${day}#` : `#${day} ${time}#`;
		}
		default:
			// Numbers are written the same in every locale: a period, no leading space.
			return toStr(v, DEFAULT_ENV);
	}
}

/** `Write #n, items`: the items separated by commas, then CR LF unless the list ends in `;`/`,`. */
export function fileWrite(
	s: VbaSession,
	n: number,
	items: readonly Value[],
	newline: boolean,
): void {
	const f = output(s, n);
	const text = items.map(writeItem).join(',');
	f.writeText(newline ? text + CRLF : `${text},`, s);
}

const peek = (f: OpenFile): number => (f.pos < f.size ? (f.bytes[f.pos] as number) : -1);

/** Advance one character, keeping file positions in bytes. */
function readChar(s: VbaSession, f: OpenFile): string {
	if (f.pos >= f.size) throw new VbaRuntimeError(62);
	const page = f.ansiCodePage;
	if (!isDbcs(page)) return ansiChar(f.bytes[f.pos++]!, page);
	const cp = dbcsTable(page, s);
	let code = f.bytes[f.pos++]!;
	if (isLead(code, page) && f.pos < f.size && f.bytes[f.pos] !== 0)
		code = (code << 8) | f.bytes[f.pos++]!;
	return String.fromCharCode(cp.decode[code]!);
}

/** Skips a line end (CR, CR LF or LF) at the position. */
function skipLineEnd(f: OpenFile): void {
	if (peek(f) === CR) f.pos++;
	if (peek(f) === LF) f.pos++;
}

const isBlank = (c: number): boolean => c === 32 || c === 9;
const endsField = (c: number): boolean => c === 44 || c === CR || c === LF || c === -1;

/** How `Input #` fills one target, by its declared type; `value` is a Variant. */
export type InputKind = 'string' | 'number' | 'date' | 'boolean' | 'value';

/** One field of `Input #`: its text and whether it was quoted, starts with `#` or is plain. */
interface Field {
	readonly text: string;
	readonly form: 'quoted' | 'hash' | 'plain';
}

/**
 * Reads one field. A quoted field ends at its closing mark; a plain field that starts like a
 * number, read into anything but a String, ends at a space too ("7 8" is two fields), and any other
 * field, one that starts with `#` included, ends at a comma or the line end, its trailing spaces
 * dropped. What follows a field (spaces, then one comma or line end) is skipped.
 */
function readField(s: VbaSession, f: OpenFile, kind: InputKind): Field {
	while (isBlank(peek(f))) f.pos++;
	if (f.pos >= f.size) throw new VbaRuntimeError(62);
	let text = '';
	const add = () => {
		checkStringLength(text.length + 1, s.limits);
		if (isDbcs(f.ansiCodePage) && text.length % 4096 === 0) pollWork(s);
		text += readChar(s, f);
	};
	const c = peek(f);
	const form: Field['form'] = c === 34 ? 'quoted' : c === 35 ? 'hash' : 'plain';
	if (c === 34) {
		f.pos++;
		while (f.pos < f.size && peek(f) !== c) add();
		if (f.pos < f.size) f.pos++;
	} else if (kind !== 'string' && NUMBER_START.test(String.fromCharCode(c))) {
		while (!endsField(peek(f)) && !isBlank(peek(f))) add();
	} else {
		while (!endsField(peek(f))) add();
		let end = text.length;
		while (end > 0 && isBlank(text.charCodeAt(end - 1))) end--;
		text = text.slice(0, end);
	}
	while (isBlank(peek(f))) f.pos++;
	if (peek(f) === 44) f.pos++;
	else skipLineEnd(f);
	f.lastByte = f.pos;
	return { text, form };
}

const NUMBER_START = /[0-9+\-.&]/;

/**
 * The value a field that starts with `#` stands for: exactly `#TRUE#`, `#FALSE#`, `#NULL#` or
 * `#ERROR n#` as `Write #` spells them, or a date between `#`s; any other text stays text.
 */
function hashValue(s: VbaSession, text: string): Value {
	if (text === '#TRUE#' || text === '#FALSE#') return vBool(text === '#TRUE#');
	if (text === '#NULL#') return NULL;
	const err = /^#ERROR (\d+)#$/.exec(text);
	if (err) return vErr(Number(err[1]));
	const day = text.length > 2 && text.endsWith('#') ? text.slice(1, -1) : '';
	const date = parseDate(day, s.locale, currentYear(s));
	return date === undefined ? vStr(text) : vDate(date);
}

/**
 * A field read into a Date or a Boolean (Excel): text gives 0 or False, a number raises 6 unless
 * it is written with `&H` or `&O`, and a `#` field must hold a value of that very type, else 13.
 */
function typedValue(s: VbaSession, { text, form }: Field, vt: 7 | 11): Value {
	if (form === 'hash') {
		const v = hashValue(s, text);
		if (v.vt !== vt) throw new VbaRuntimeError(13);
		return v;
	}
	const v = form === 'plain' ? plainValue(text) : EMPTY;
	if (v.vt === 8 || v.vt === 0) return EMPTY;
	if (!text.startsWith('&')) throw new VbaRuntimeError(6);
	return v;
}

const NUMBER_PREFIX = /^([+-]?)(?:&H([0-9A-F]+)|&O([0-7]+)|(\d*)(?:\.(\d*))?([ED][+-]?\d+)?)/i;
const CURRENCY_MAX = 9223372036854775807n;
const DECIMAL_MAX = 79228162514264337593543950335n;

/**
 * A plain field read into a Variant: the number its text starts with, in the smallest type that
 * holds it exactly (Excel, the file_input_numbers case): Integer, Long, then Double for whole
 * numbers up to 2^53 and Decimal past that; Currency for up to four decimals, else Decimal; Double
 * with an exponent. `&H` and `&O` give Integer or Long. Text that is no number stays a String.
 */
function plainValue(text: string): Value {
	if (text === '') return EMPTY;
	const m = NUMBER_PREFIX.exec(text);
	if (!m || !(m[2] || m[3] || m[4] || m[5])) return vStr(text);
	const sign = m[1] === '-' ? -1n : 1n;
	if (m[2] || m[3]) {
		const raw = BigInt(m[2] ? `0x${m[2]}` : `0o${m[3]}`);
		if (raw <= 0xffffn) return vInt(Number(sign * BigInt.asIntN(16, raw)));
		if (raw <= 0xffffffffn) return vLng(Number(sign * BigInt.asIntN(32, raw)));
		throw new VbaRuntimeError(6);
	}
	const whole = m[4] ?? '';
	const fraction = (m[5] ?? '').replace(/0+$/, '');
	if (m[6]) return vDbl(Number(`${m[1]}${whole || '0'}.${m[5] || '0'}e${m[6].slice(1)}`));
	const digits = BigInt(`${whole}${fraction}` || '0') * sign;
	if (fraction === '') {
		const n = Number(digits);
		if (n >= -32768 && n <= 32767) return vInt(n + 0);
		if (n >= -2147483648 && n <= 2147483647) return vLng(n);
		if (Math.abs(n) <= 2 ** 53) return vDbl(n);
		return digits <= DECIMAL_MAX && -digits <= DECIMAL_MAX ? vDec(digits, 0) : vDbl(n);
	}
	if (fraction.length <= 4) {
		const scaled = digits * 10n ** BigInt(4 - fraction.length);
		if (scaled <= CURRENCY_MAX && -scaled <= CURRENCY_MAX) return vCur(scaled);
	}
	if (fraction.length <= 28 && digits <= DECIMAL_MAX && -digits <= DECIMAL_MAX)
		return vDec(digits, fraction.length);
	return vDbl(Number(`${m[1]}${whole || '0'}.${fraction}`));
}

/**
 * `Input #n, targets`: one value per target, by the target's kind. A String target gets the
 * field's text; a number target gets `Val` of a plain field and 0 for a quoted or `#` one (Excel);
 * any other target gets the value the field stands for, which the executor assigns with the usual
 * coercion.
 */
export function fileInput(s: VbaSession, n: number, targets: readonly InputKind[]): Value[] {
	const f = input(s, n);
	return targets.map((kind) => {
		const field = readField(s, f, kind);
		if (kind === 'string') return vStr(field.text);
		if (kind === 'number') return field.form === 'plain' ? val(vStr(field.text), s) : vInt(0);
		if (kind === 'date' || kind === 'boolean')
			return typedValue(s, field, kind === 'date' ? 7 : 11);
		if (field.form === 'quoted') return vStr(field.text);
		return field.form === 'hash' ? hashValue(s, field.text) : plainValue(field.text);
	});
}

/** `Line Input #n, s`: the characters up to a CR (with its LF), or to the end of the file. */
export function fileLineInput(s: VbaSession, n: number): Value {
	const f = input(s, n);
	if (f.pos >= f.size) throw new VbaRuntimeError(62);
	let text = '';
	while (f.pos < f.size && peek(f) !== CR) {
		checkStringLength(text.length + 1, s.limits);
		if (isDbcs(f.ansiCodePage) && text.length % 4096 === 0) pollWork(s);
		text += readChar(s, f);
	}
	skipLineEnd(f);
	f.lastByte = f.pos;
	return vStr(text);
}

/** `Input(count, #n)`: the next `count` characters, line ends included. */
export function fileInputChars(s: VbaSession, count: number, n: number): Value {
	const f = input(s, n);
	if (count < 0) throw new VbaRuntimeError(5);
	checkStringLength(count, s.limits);
	if (isDbcs(f.ansiCodePage)) {
		if (!f.canRead) throw new VbaRuntimeError(54);
		const start = f.pos;
		let text = '';
		chargeWork(s, count);
		try {
			for (let i = 0; i < count; i++) {
				if (i % 4096 === 0) pollWork(s);
				text += readChar(s, f);
			}
		} catch (error) {
			f.pos = start;
			throw error;
		}
		f.lastByte = f.pos;
		return vStr(text);
	}
	const bytes = f.readBytes(count);
	let text = '';
	for (const b of bytes) text += ansiChar(b, f.ansiCodePage);
	return vStr(text);
}

/** `InputB(count, #n)`: raw bytes in a String, including any unmatched final byte. */
export function fileInputBytes(s: VbaSession, count: number, n: number): Value {
	const f = input(s, n);
	if (!Number.isSafeInteger(count) || count < 0) throw new VbaRuntimeError(5);
	checkStringLength(Math.ceil(count / 2), s.limits);
	if (!f.canRead) throw new VbaRuntimeError(54);
	const start = f.pos;
	if (start + count > f.size) throw new VbaRuntimeError(62);
	const data = packBytes(count, (i) => f.bytes[start + i]!, s);
	f.pos = start + count;
	f.lastByte = f.pos;
	return data;
}

export { CRLF };
