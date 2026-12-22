// VarPtr, StrPtr, ObjPtr and AddressOf: opaque addresses (runtime/addresses.ts). VarPtr needs the
// storage its argument names, so these compile here rather than through the library dispatch.
import type { Expression } from '../../lang/index';
import {
	VbaRuntimeError,
	letAs,
	not,
	scalar,
	vLLng,
	VT,
	type Ref,
	type Value,
} from '../../runtime/index';
import type { CallSite, LibraryFunction } from '../../semantic/index';
import type { Frame } from '../frame';
import { andThen } from '../async';
import { InterfaceView } from '../objects/interface-view';
import { ElementRef, FieldRef, TempCell } from '../storage';
import { fail, type Compiler, type Eval } from './types';

function variableAddress(ref: Ref, f: Frame): Value {
	const { addresses } = f.session;
	if (ref instanceof ElementRef) return vLLng(BigInt(addresses.element(ref.array, ref.at)));
	if (ref instanceof FieldRef) return vLLng(BigInt(addresses.field(ref.udt, ref.index)));
	const v = ref instanceof TempCell ? undefined : ref.get();
	if (v?.vt === VT.Array) throw new VbaRuntimeError(13);
	// A record variable's address is its first field's.
	if (v?.vt === VT.UserDefinedType) return vLLng(BigInt(addresses.field(v.v, 0)));
	return vLLng(BigInt(addresses.of(ref)));
}

function objectAddress(v: Value, f: Frame): Value {
	if (v.vt !== VT.Object) throw new VbaRuntimeError(424);
	const { addresses } = f.session;
	if (!(v.v instanceof InterfaceView)) return addresses.object(v.v);
	// Each interface of one object has an address of its own, always the same one.
	const { instance, iface } = v.v;
	const slot = instance.module.implements.indexOf(iface) + 1;
	return vLLng(BigInt(addresses.of(instance, 24)) + BigInt(slot * 8));
}

/**
 * `Not arr` of an array variable: VBA complements the address of the array's descriptor, so
 * `(Not arr) = -1` and `(Not Not arr) = 0` test for a dynamic array without storage.
 */
export function notArray(x: Compiler, operand: Expression): Eval {
	const value = x.value(operand);
	return (f) =>
		andThen(value(f), (v) => {
			if (v.vt !== VT.Array) throw new VbaRuntimeError(13);
			return not(f.session.addresses.array(v.v), true, f.session);
		});
}

/** The address function a library entry is, or undefined for every other entry. */
export function addressCall(x: Compiler, entry: LibraryFunction, site: CallSite): Eval | undefined {
	const argument: Expression | null | undefined = site.params[0]?.expression;
	switch (entry.name) {
		case 'VarPtr': {
			if (!argument) return fail(449);
			const ref = x.ref(argument);
			return (f) => andThen(ref(f), (r) => variableAddress(r, f));
		}
		case 'StrPtr': {
			if (!argument) return fail(449);
			const value = x.scalar(argument);
			return (f) =>
				andThen(value(f), (v) =>
					f.session.addresses.string(letAs(VT.String, scalar(v), f.session)),
				);
		}
		case 'ObjPtr': {
			if (!argument) return fail(449);
			const value = x.value(argument);
			return (f) => andThen(value(f), (v) => objectAddress(v, f));
		}
		default:
			return undefined;
	}
}
