// The variables of a standard or document module, and the Static locals of its procedures. They
// live for the life of the program and are cleared by `End` ([MS-VBAL] 5.4.2.18).
import type { Ref } from '../runtime/index';
import { clearCell } from './storage';
import type { BoundModule, BoundProcedure } from '../semantic/index';

export class ModuleState {
	vars: Ref[] = [];
	readonly statics = new Map<BoundProcedure, Ref[]>();
	private initialized = false;

	constructor(
		readonly module: BoundModule,
		private readonly init: () => Ref[],
	) {}

	/** Creates the variables on first use (array bounds may name constants of other modules). */
	ensure(): this {
		if (!this.initialized) {
			this.initialized = true;
			this.vars = this.init();
		}
		return this;
	}

	/** An Unload in a running program releases object references (including
	 * WithEvents connections) and keeps the existing compiled slot accessors valid. */
	unload(): void {
		const clear = (cells: readonly Ref[]) => {
			for (const cell of cells) clearCell(cell);
		};
		clear(this.vars);
		for (const cells of this.statics.values()) clear(cells);
		this.reset();
		this.ensure();
	}

	reset(): void {
		this.initialized = false;
		this.vars = [];
		this.statics.clear();
	}
}
