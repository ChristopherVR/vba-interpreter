// An object seen through an interface it implements ([MS-VBAL] 5.3.1.3): `Dim s As IShape` holding
// a CCircle. Member `Area` runs the class's `IShape_Area`; identity, TypeName and the reference
// count are the instance's.
import type { NamedArgs, Value, VbaObject, VObj } from '../../runtime/index';
import type { BoundModule, BoundProcedure } from '../../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import type { Access, ClassInstance } from './class-instance';
import { VIEW, counted, type Counted } from './lifetime';

export class InterfaceView implements VbaObject, Counted {
	constructor(
		readonly instance: ClassInstance,
		readonly iface: BoundModule,
	) {
		counted(this);
		(this as unknown as Record<symbol, unknown>)[VIEW] = instance;
	}

	typeName(): string {
		return this.instance.typeName();
	}

	identity(): unknown {
		return this.instance;
	}

	/** The implementing member's name: `IShape_Area`, or the default member's. */
	member(name: string): string {
		const n = name === '' ? this.iface.defaultMember?.name : name;
		return n === undefined ? '' : `${this.iface.name}_${n}`;
	}

	/** Named arguments address the public interface, even if the implementation renames a parameter. */
	contract(name: string, access: Access): BoundProcedure | undefined {
		const group =
			name === '' ? this.iface.defaultMember : this.iface.groups.get(name.toLowerCase());
		return group?.forAccess(access) ?? undefined;
	}

	get(name: string, args: readonly Value[], named?: NamedArgs): MaybeValue {
		return this.instance.external(
			this.member(name),
			'get',
			args,
			named,
			undefined,
			true,
			this.contract(name, 'get'),
		);
	}

	let(name: string, args: readonly Value[], value: Value, named?: NamedArgs): MaybePromise<void> {
		const r = this.instance.external(
			this.member(name),
			'let',
			args,
			named,
			value,
			true,
			this.contract(name, 'let'),
		);
		return andThen(r, () => undefined);
	}

	set(name: string, args: readonly Value[], value: VObj, named?: NamedArgs): MaybePromise<void> {
		const r = this.instance.external(
			this.member(name),
			'set',
			args,
			named,
			value,
			true,
			this.contract(name, 'set'),
		);
		return andThen(r, () => undefined);
	}

	call(name: string, args: readonly Value[], named?: NamedArgs): MaybeValue {
		return this.instance.external(
			this.member(name),
			'call',
			args,
			named,
			undefined,
			true,
			this.contract(name, 'call'),
		);
	}

	retain(): void {
		this.instance.retain();
	}

	release(): void {
		this.instance.release();
	}

	escape(): void {
		this.instance.escape();
	}
}
