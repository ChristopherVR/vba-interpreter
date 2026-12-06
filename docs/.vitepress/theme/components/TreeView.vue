<script setup lang="ts">
// One node of the playground's parse tree, with its children folded under it.
import type { TreeNode } from '../playground/protocol';

defineProps<{ node: TreeNode; depth?: number }>();
</script>

<template>
	<details v-if="node.children.length" class="tv" :open="(depth ?? 0) < 2">
		<summary>
			<span class="tv-kind">{{ node.kind }}</span>
			<span v-if="node.label" class="tv-label">{{ node.label }}</span>
			<span class="tv-line">line {{ node.line }}</span>
		</summary>
		<TreeView
			v-for="(child, i) in node.children"
			:key="i"
			:node="child"
			:depth="(depth ?? 0) + 1"
		/>
	</details>
	<div v-else class="tv tv-leaf">
		<span class="tv-kind">{{ node.kind }}</span>
		<span v-if="node.label" class="tv-label">{{ node.label }}</span>
		<span class="tv-line">line {{ node.line }}</span>
	</div>
</template>

<style scoped>
.tv {
	margin-left: 14px;
	font-family: var(--vp-font-family-mono);
	font-size: 12.5px;
	line-height: 1.7;
}
.tv > summary {
	margin: 0 0 0 -14px !important;
	cursor: pointer;
}
.tv-leaf {
	padding-left: 0;
}
.tv-kind {
	color: var(--vi-navy);
	font-weight: 500;
}
.tv-label {
	margin-left: 6px;
	color: var(--vi-ink);
}
.tv-line {
	margin-left: 8px;
	color: var(--vi-ink-3);
	font-size: 11.5px;
}
</style>
