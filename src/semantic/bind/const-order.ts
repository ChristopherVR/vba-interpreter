// The order a module's constants are worked out in: each after the constants of its own module it
// uses, so no reader has to recurse through a chain of them. The walk keeps its own stack, since
// a source may chain more constants than the JavaScript stack has room for.
import { forEachChild, type Expression } from '../../lang/index';
import type { BoundModule } from '../module';
import type { BindingTable } from '../program';
import type { ConstSymbol } from '../symbols';

/** The constants of module `m` an expression reads. Its depth is bounded by the parser. */
function uses(e: Expression, m: BoundModule, table: BindingTable, out: ConstSymbol[]): void {
	const b = table.bindings.get(e);
	if (b?.kind === 'const' && b.symbol.module === m.name && b.symbol.procedure === null)
		out.push(b.symbol);
	forEachChild(e, (child) => uses(child as Expression, m, table, out));
}

/** Sorts the module's constants so each follows the constants of its own module it uses. */
export function orderConsts(m: BoundModule, table: BindingTable): void {
	const seen = new Set<ConstSymbol>();
	const sorted: ConstSymbol[] = [];
	const stack: { readonly symbol: ConstSymbol; readonly deps: ConstSymbol[]; next: number }[] = [];
	const enter = (symbol: ConstSymbol): void => {
		// A constant seen before is sorted already, or part of a cycle, which evaluation reports.
		if (seen.has(symbol)) return;
		seen.add(symbol);
		const deps: ConstSymbol[] = [];
		uses(symbol.value, m, table, deps);
		stack.push({ symbol, deps, next: 0 });
	};
	for (const c of m.consts) {
		enter(c);
		for (let top = stack.at(-1); top; top = stack.at(-1)) {
			const dep = top.deps[top.next++];
			if (dep) enter(dep);
			else {
				sorted.push(top.symbol);
				stack.pop();
			}
		}
	}
	m.consts.length = 0;
	for (const c of sorted) m.consts.push(c);
}
