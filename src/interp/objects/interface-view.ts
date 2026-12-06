// An object seen through an interface it implements ([MS-VBAL] 5.3.1.3): `Dim s As IShape` holding
// a CCircle. Member `Area` runs the class's `IShape_Area`; identity, TypeName and the reference
// count are the instance's.
import type { NamedArgs, Value, VbaObject, VObj } from '../../runtime/index';
import type { BoundModule } from '../../semantic/index';
import { andThen, type MaybePromise, type MaybeValue } from '../async';
import { TempCell } from '../storage';
import type { ClassInstance } from './class-instance';
import { VIEW, counted, type Counted } from './lifetime';

export class InterfaceView implements VbaObject, Counted {
	constructor(
		readonly instance: ClassInstance,
		readonly iface: BoundModule,
		private readonly activeRun: () => import('../run-context').RunContext,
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

	get(name: string, args: readonly Value[], named?: NamedArgs): MaybeValue {
		return this.instance.dispatch(
			this.member(name),
			'get',
			args.map((a) => new TempCell(a)),
			named,
			undefined,
			this.activeRun(),
			true,
		);
	}

	let(name: string, args: readonly Value[], value: Value): MaybePromise<void> {
		const r = this.instance.dispatch(
			this.member(name),
			'let',
			args.map((a) => new TempCell(a)),
			undefined,
			value,
			this.activeRun(),
			true,
		);
		return andThen(r, () => undefined);
	}

	set(name: string, args: readonly Value[], value: VObj): MaybePromise<void> {
		const r = this.instance.dispatch(
			this.member(name),
			'set',
			args.map((a) => new TempCell(a)),
			undefined,
			value,
			this.activeRun(),
			true,
		);
		return andThen(r, () => undefined);
	}

	call(name: string, args: readonly Value[], named?: NamedArgs): MaybeValue {
		return this.instance.dispatch(
			this.member(name),
			'call',
			args.map((a) => new TempCell(a)),
			named,
			undefined,
			this.activeRun(),
			true,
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
