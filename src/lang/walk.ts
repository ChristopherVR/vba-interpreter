import type { Span } from './span';

/** Any node of the tree: everything with a `kind` and a `span`. */
export interface AnyNode {
	readonly kind: string;
	readonly span: Span;
}

function isNode(value: unknown): value is AnyNode {
	return (
		typeof value === 'object' &&
		value !== null &&
		typeof (value as { kind?: unknown }).kind === 'string' &&
		'span' in value
	);
}

/**
 * Calls `visit` for each direct child node of `node` (sub-expressions, statements, declarators,
 * names), in property order. Iterative callers use it to walk the tree without recursion.
 */
export function forEachChild(node: AnyNode, visit: (child: AnyNode) => void): void {
	for (const [key, value] of Object.entries(node)) {
		if (key === 'span') continue;
		if (Array.isArray(value)) {
			for (const item of value) if (isNode(item)) visit(item);
		} else if (isNode(value)) visit(value);
	}
}
