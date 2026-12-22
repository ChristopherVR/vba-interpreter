// Finds the circles in a graph of declarations (constants, Types).

/** One reference of a declaration to another; `at` is where it is written. */
export interface Reference<T, At> {
	readonly to: T;
	readonly at: At;
}

/** A step of a circle: the declaration, and its reference to the next one. */
export interface Step<T, At> {
	readonly from: T;
	readonly reference: Reference<T, At>;
}

/** Following a circle back costs time, so only this many are described. */
const MAX_CIRCLES = 100;

/**
 * The circles of a graph, one for each reference that leads back to a declaration still being
 * followed; the last step of each is that reference. Iterative, and linear in nodes and
 * references, so neither a long chain nor a dense graph can exhaust the stack or the time.
 */
export function circles<T, At>(
	nodes: Iterable<T>,
	referencesOf: (node: T) => readonly Reference<T, At>[],
): Step<T, At>[][] {
	const found: Step<T, At>[][] = [];
	const state = new Map<T, 'open' | 'done'>();
	for (const root of nodes) {
		if (state.has(root)) continue;
		state.set(root, 'open');
		const path = [{ node: root, references: referencesOf(root), next: 0 }];
		for (let top = path.at(-1); top; top = path.at(-1)) {
			const reference = top.references[top.next++];
			if (!reference) {
				state.set(top.node, 'done');
				path.pop();
				continue;
			}
			const seen = state.get(reference.to);
			if (seen === 'open') {
				const steps = path.slice(path.findIndex((p) => p.node === reference.to));
				found.push(
					steps.map((p) => ({
						from: p.node,
						reference: p.references[p.next - 1] as Reference<T, At>,
					})),
				);
				if (found.length >= MAX_CIRCLES) return found;
			} else if (seen === undefined) {
				state.set(reference.to, 'open');
				path.push({ node: reference.to, references: referencesOf(reference.to), next: 0 });
			}
		}
	}
	return found;
}
