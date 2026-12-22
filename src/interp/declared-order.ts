// What a constant or Enum member is computed from. `DeclaredValues` works these out first, oldest
// first, so a chain of any length is evaluated without recursion.
import { forEachChild, type Expression } from '../lang/index';
import type { BoundProgram, ConstSymbol, EnumMemberSymbol } from '../semantic/index';

/** A name whose value the program declares. */
export type DeclaredName = ConstSymbol | EnumMemberSymbol;

function collect(program: BoundProgram, e: Expression, out: DeclaredName[]): void {
	const b = program.binding(e);
	if (b?.kind === 'const' || b?.kind === 'enumMember') out.push(b.symbol);
	// Depth is bounded by the parser's nesting limit.
	forEachChild(e, (child) => collect(program, child as Expression, out));
}

/** The declared names `s` reads directly. */
function sources(program: BoundProgram, s: DeclaredName): DeclaredName[] {
	const out: DeclaredName[] = [];
	if (s.value) collect(program, s.value, out);
	else if (s.kind === 'enumMember' && s.previous) out.push(s.previous);
	return out;
}

/**
 * Runs `evaluate` for everything `root` depends on that is not `known`, dependencies first, then
 * for `root`. A name in a cycle is evaluated while one it needs is still missing; the evaluator
 * reports that.
 */
export function evaluateInOrder(
	program: BoundProgram,
	root: DeclaredName,
	known: (s: DeclaredName) => boolean,
	evaluate: (s: DeclaredName) => void,
): void {
	const entered = new Set<DeclaredName>([root]);
	const stack = [{ name: root, deps: sources(program, root) }];
	for (let top = stack.at(-1); top; top = stack.at(-1)) {
		const dep = top.deps.shift();
		if (!dep) {
			stack.pop();
			if (!known(top.name)) evaluate(top.name);
		} else if (!known(dep) && !entered.has(dep)) {
			entered.add(dep);
			stack.push({ name: dep, deps: sources(program, dep) });
		}
	}
}
