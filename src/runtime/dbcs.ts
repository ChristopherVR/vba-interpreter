// The shared code page codec. Codes are single bytes or a lead byte << 8 | trail.
import { binaryString, byteAt, byteLength } from './binary-string';
import { buildCjkPage } from './cjk-pages';
import { japanesePage, isLead as japaneseLead } from './cp932';
import { chargeWork, pollWork, type VbaEnv } from './env';
import { checkStringLength } from './limits';
import type { WindowsCodePage, AnsiCodePage } from './locale';
import type { VStr } from './value';

type DbcsPage = Exclude<WindowsCodePage, AnsiCodePage>;
export interface DbcsTable {
	readonly page: DbcsPage;
	readonly encode: Uint16Array;
	readonly decode: Uint16Array;
}

const cache = new Map<DbcsPage, DbcsTable>();
export const isDbcs = (page: WindowsCodePage | undefined): page is DbcsPage =>
	page === 932 || page === 936 || page === 949 || page === 950;

export function dbcsTable(page: DbcsPage, env: VbaEnv): DbcsTable {
	if (page === 932) return japanesePage(env);
	const cached = cache.get(page);
	if (cached) return cached;
	const table = buildCjkPage(page, env);
	cache.set(page, table);
	return table;
}

export const isLead = (byte: number, page: DbcsPage): boolean =>
	page === 932 ? japaneseLead(byte) : byte >= 0x81 && byte <= 0xfe;

export function encodeDbcs(text: string, page: DbcsTable, env: VbaEnv): VStr {
	checkStringLength(text.length, env.limits);
	chargeWork(env, text.length);
	let result = '';
	let pending: number | undefined;
	function append(b: number): void {
		if (pending === undefined) pending = b;
		else {
			result += String.fromCharCode(pending | (b << 8));
			pending = undefined;
		}
	}
	eachDbcsByte(text, page, env, append);
	return binaryString(result, pending);
}

export function eachDbcsByte(
	text: string,
	page: DbcsTable,
	env: VbaEnv,
	append: (byte: number) => void,
): void {
	for (let i = 0; i < text.length; i++) {
		if (i % 4096 === 0) pollWork(env);
		const code = page.encode[text.charCodeAt(i)]!;
		if (code > 255) append(code >> 8);
		append(code & 255);
	}
}

export function decodeDbcs(source: VStr | Uint8Array, page: DbcsTable, env: VbaEnv): string {
	const size = 'vt' in source ? byteLength(source) : source.length;
	const at = (i: number) => ('vt' in source ? byteAt(source, i) : source[i]!);
	chargeWork(env, size);
	let result = '';
	for (let i = 0; i < size; i++) {
		if (result.length % 4096 === 0) pollWork(env);
		let code = at(i);
		if (isLead(code, page.page) && i + 1 < size) {
			const next = at(i + 1);
			// Invalid pairs consume both bytes, except before NUL or at end of input.
			if (next !== 0) {
				code = (code << 8) | next;
				i++;
			}
		}
		checkStringLength(result.length + 1, env.limits);
		result += String.fromCharCode(page.decode[code]!);
	}
	return result;
}
