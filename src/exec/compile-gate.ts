// Which procedures can run: VBA compiles a module when one of its procedures is first used, so a
// compile error blocks the procedures of its module and every procedure that calls into it, and
// nothing else.
import type { VbaProgramDiagnostic } from './contract';
import type { BoundModule, BoundProcedure, BoundProgram } from '../semantic/index';

export class CompileGate {
	private readonly broken = new Map<BoundModule, VbaProgramDiagnostic>();
	private readonly verdicts = new Map<BoundProcedure, VbaProgramDiagnostic | null>();

	private blocked: ReadonlySet<BoundProcedure> | undefined;

	constructor(
		private readonly program: BoundProgram,
		diagnostics: readonly VbaProgramDiagnostic[],
	) {
		for (const d of diagnostics) {
			if (d.severity !== 'error') continue;
			const m = program.module(d.module);
			if (m && !this.broken.has(m)) this.broken.set(m, d);
		}
	}

	/** The first compile error of the module, if any (raised when the module is used). */
	moduleError(m: BoundModule): VbaProgramDiagnostic | null {
		return this.broken.size === 0 ? null : (this.broken.get(m) ?? null);
	}

	/**
	 * Whether a compile error keeps `p` from running, for asking about every procedure of a
	 * project: found once for all of them, by walking the calls back from the broken modules.
	 */
	isBlocked(p: BoundProcedure): boolean {
		if (this.broken.size === 0) return false;
		return (this.blocked ??= this.reachBroken()).has(p);
	}

	private reachBroken(): Set<BoundProcedure> {
		const callers = new Map<BoundProcedure, BoundProcedure[]>();
		const reached = new Set<BoundProcedure>();
		for (const m of this.program.modules)
			for (const p of m.procedures) {
				if (this.broken.has(m)) reached.add(p);
				for (const callee of p.facts.callees) {
					const list = callers.get(callee);
					if (list) list.push(p);
					else callers.set(callee, [p]);
				}
			}
		// A Set visits what is added while it is walked.
		for (const p of reached) for (const caller of callers.get(p) ?? []) reached.add(caller);
		return reached;
	}

	/** The compile error that keeps `p` from running: its module's, or a callee's module's. */
	blocking(p: BoundProcedure): VbaProgramDiagnostic | null {
		if (this.broken.size === 0) return null;
		const known = this.verdicts.get(p);
		if (known !== undefined) return known;
		const seen = new Set<BoundProcedure>();
		const stack = [p];
		let found: VbaProgramDiagnostic | null = null;
		while (stack.length > 0 && !found) {
			const q = stack.pop() as BoundProcedure;
			if (seen.has(q)) continue;
			seen.add(q);
			found = this.broken.get(q.module) ?? null;
			for (const c of q.facts.callees) stack.push(c);
		}
		this.verdicts.set(p, found);
		return found;
	}
}
