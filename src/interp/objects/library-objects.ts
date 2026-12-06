// The `Err` and `Debug` objects of VBA's library as host objects, so `Err.Number`, `With Err`,
// `Err.Raise Number:=5` and `Debug.Assert` go through the same member access as any object.
import {
	EMPTY,
	VbaRuntimeError,
	debugAssert,
	given,
	noMember,
	scalar,
	toBool,
	toDbl,
	toLng,
	toStr,
	vLng,
	vStr,
	type NamedArgs,
	type Value,
	type VbaObject,
	type VbaSession,
} from '../../runtime/index';

const RAISE_PARAMS = ['number', 'source', 'description', 'helpfile', 'helpcontext'];

/** Positional and named arguments placed on a parameter list (named by lower-case name). */
function placed(params: readonly string[], args: readonly Value[], named?: NamedArgs): (Value | undefined)[] {
	const out: (Value | undefined)[] = params.map((_, i) => args[i]);
	if (named)
		for (const [n, v] of named) {
			const i = params.indexOf(n.toLowerCase());
			if (i < 0) throw new VbaRuntimeError(448);
			out[i] = v;
		}
	return out.map((v) => (v && given(v) ? v : undefined));
}

export function errObject(s: VbaSession): VbaObject {
	const err = s.err;
	const text = (v: Value | undefined): string | undefined =>
		v === undefined ? undefined : toStr(scalar(v), s.locale);
	const read = (name: string): Value => {
		switch (name.toLowerCase()) {
			case '':
			case 'number':
				return vLng(err.number);
			case 'description':
				return vStr(err.description);
			case 'source':
				return vStr(err.source);
			case 'helpfile':
				return vStr(err.helpFile);
			case 'helpcontext':
				return vLng(err.helpContext);
			case 'lastdllerror':
				return vLng(err.lastDllError);
			default:
				return noMember(name);
		}
	};
	const invoke = (name: string, args: readonly Value[], named?: NamedArgs): Value => {
		switch (name.toLowerCase()) {
			case 'raise': {
				const [n, source, description, helpFile, helpContext] = placed(RAISE_PARAMS, args, named);
				if (n === undefined) throw new VbaRuntimeError(449);
				return err.raise(
					toDbl(scalar(n), s.locale),
					text(source),
					text(description),
					text(helpFile),
					helpContext === undefined ? undefined : toLng(scalar(helpContext), s.locale),
				);
			}
			case 'clear':
				err.clear();
				return EMPTY;
			default:
				if (args.length > 0) throw new VbaRuntimeError(450);
				return read(name);
		}
	};
	return {
		typeName: () => 'ErrObject',
		get: invoke,
		call: invoke,
		let: (name, args, value) => {
			if (args.length > 0) throw new VbaRuntimeError(450);
			const v = scalar(value);
			switch (name.toLowerCase()) {
				case '':
				case 'number':
					err.number = toLng(v, s.locale);
					if (!err.description) err.description = new VbaRuntimeError(err.number).description;
					return;
				case 'description':
					err.description = toStr(v, s.locale);
					return;
				case 'source':
					err.source = toStr(v, s.locale);
					return;
				case 'helpfile':
					err.helpFile = toStr(v, s.locale);
					return;
				case 'helpcontext':
					err.helpContext = toLng(v, s.locale);
					return;
				default:
					noMember(name);
			}
		},
		set: (name) => noMember(name),
	};
}

export function debugObject(s: VbaSession): VbaObject {
	const call = (name: string, args: readonly Value[]): Value => {
		if (name.toLowerCase() !== 'assert') return noMember(name);
		const v = args[0];
		if (v === undefined) throw new VbaRuntimeError(449);
		debugAssert(s, toBool(scalar(v), s.locale));
		return EMPTY;
	};
	return {
		typeName: () => 'Debug',
		get: call,
		call,
		let: (name) => noMember(name),
		set: (name) => noMember(name),
	};
}
