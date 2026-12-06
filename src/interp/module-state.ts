// The variables of a standard or document module, and the Static locals of its procedures. They
// live for the life of the program and are cleared by `End` ([MS-VBAL] 5.4.2.18).
import type { Ref } from '../runtime/index';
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

	reset(): void {
		this.initialized = false;
		this.vars = [];
		this.statics.clear();
	}
}
