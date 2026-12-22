// The registry settings functions ([MS-VBAL] 6.1.2.8): GetSetting, SaveSetting, DeleteSetting and
// GetAllSettings, over a store the host passes in its platform. There is never a registry: without
// a store each raises error 445.
import { scalar, toStr } from './coerce';
import { VbaArray } from './array';
import { VbaRuntimeError, notSupported } from './errors';
import type { MaybePromise } from './host';
import { checkStringLength } from './limits';
import type { VbaSettings } from './platform';
import type { VbaSession } from './session';
import { EMPTY, given, VT, vArr, vStr, type Value } from './value';

function store(s: VbaSession, what: string): VbaSettings {
	return s.platform.settings ?? notSupported(what);
}

/** A name argument: Null is error 94 and an empty name error 5, as the registry has none. */
function name(s: VbaSession, v: Value | undefined): string {
	const text = v === undefined || !given(v) ? '' : toStr(scalar(v), s);
	if (text === '') throw new VbaRuntimeError(5);
	return text;
}

const map = <T, U>(r: MaybePromise<T>, f: (v: T) => U): MaybePromise<U> =>
	r instanceof Promise ? r.then(f) : f(r);

/** `GetSetting(appname, section, key, [default])`: the default (or "") when it is not saved. */
export function getSetting(
	s: VbaSession,
	app: Value,
	section: Value,
	key: Value,
	fallback?: Value,
): MaybePromise<Value> {
	const from = store(s, 'GetSetting');
	const other = given(fallback) ? toStr(scalar(fallback), s) : '';
	return map(from.get(name(s, app), name(s, section), name(s, key)), (found) => {
		const text = found ?? other;
		checkStringLength(text.length, s.limits);
		return vStr(text);
	});
}

/** `SaveSetting appname, section, key, setting`. */
export function saveSetting(
	s: VbaSession,
	app: Value,
	section: Value,
	key: Value,
	setting: Value,
): MaybePromise<Value> {
	const to = store(s, 'SaveSetting');
	const value = toStr(scalar(setting), s);
	return map(to.set(name(s, app), name(s, section), name(s, key), value), () => EMPTY);
}

/** `DeleteSetting appname, [section], [key]`: error 5 when there is nothing to delete. */
export function deleteSetting(
	s: VbaSession,
	app: Value,
	section?: Value,
	key?: Value,
): MaybePromise<Value> {
	const from = store(s, 'DeleteSetting');
	if (given(key) && !given(section)) throw new VbaRuntimeError(5);
	const removed = from.remove(
		name(s, app),
		given(section) ? name(s, section) : undefined,
		given(key) ? name(s, key) : undefined,
	);
	return map(removed, (ok) => {
		if (!ok) throw new VbaRuntimeError(5);
		return EMPTY;
	});
}

/** `GetAllSettings(appname, section)`: a two-column String array, or Empty when there are none. */
export function getAllSettings(s: VbaSession, app: Value, section: Value): MaybePromise<Value> {
	const from = store(s, 'GetAllSettings');
	return map(from.list(name(s, app), name(s, section)), (rows) => {
		if (rows.length === 0) return EMPTY;
		const bounds = [
			{ lo: 0, hi: rows.length - 1 },
			{ lo: 0, hi: 1 },
		];
		const table = new VbaArray(VT.String, bounds, { env: s });
		rows.forEach((row, i) => {
			table.set([i, 0], vStr(row[0]));
			table.set([i, 1], vStr(row[1]));
		});
		return vArr(table);
	});
}

/** Bounds of {@link memorySettings}. */
export interface MemorySettingsLimits {
	/** Most settings held at once (default 1,000); saving more raises error 7. */
	readonly maxEntries?: number;
	/** Most UTF-16 units of names and values together (default 1,048,576); more raises error 7. */
	readonly maxChars?: number;
}

/** A settings store in memory. Names are compared without case, as the registry does. */
export function memorySettings(limits: MemorySettingsLimits = {}): VbaSettings {
	const maxEntries = limits.maxEntries ?? 1000;
	const maxChars = limits.maxChars ?? 1_048_576;
	const rows = new Map<string, { path: readonly [string, string, string]; value: string }>();
	let chars = 0;
	const id = (path: readonly string[]): string => JSON.stringify(path.map((p) => p.toLowerCase()));
	const cost = (row: { path: readonly string[]; value: string }): number =>
		row.path.reduce((n, p) => n + p.length, row.value.length);
	const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
	return {
		get: (app, section, key) => rows.get(id([app, section, key]))?.value,
		set: (app, section, key, value) => {
			const at = id([app, section, key]);
			const old = rows.get(at);
			const row = { path: old?.path ?? ([app, section, key] as const), value };
			const next = chars - (old ? cost(old) : 0) + cost(row);
			if (next > maxChars || (!old && rows.size >= maxEntries)) throw new VbaRuntimeError(7);
			chars = next;
			rows.set(at, row);
		},
		remove: (app, section, key) => {
			let found = false;
			for (const [at, row] of [...rows]) {
				const [a, sec, k] = row.path;
				if (!same(a, app)) continue;
				if (section !== undefined && !same(sec, section)) continue;
				if (key !== undefined && !same(k, key)) continue;
				rows.delete(at);
				chars -= cost(row);
				found = true;
			}
			return found;
		},
		list: (app, section) =>
			[...rows.values()]
				.filter((row) => same(row.path[0], app) && same(row.path[1], section))
				.map((row) => [row.path[2], row.value] as const),
	};
}
