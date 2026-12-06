<script setup lang="ts">
// A module window in the style of the VBA editor: the code, coloured by the library's own
// highlighter, and the Immediate pane with what the macro printed.
import type { HeroSegment } from '../hero.data';

defineProps<{
	title: string;
	procedure: string;
	lines: readonly (readonly HeroSegment[])[];
	output: readonly string[];
}>();
</script>

<template>
	<figure class="vbe" aria-label="A VBA module and what it printed">
		<div class="vbe-title">
			<span>{{ title }}</span>
			<span class="vbe-controls" aria-hidden="true"><i /><i /><i /></span>
		</div>
		<div class="vbe-combos" aria-hidden="true">
			<span class="vbe-combo">(General)</span>
			<span class="vbe-combo">{{ procedure }}</span>
		</div>
		<pre
			class="vbe-code"
		><code><span v-for="(line, i) in lines" :key="i" class="vbe-line"><span v-for="(part, j) in line" :key="j" :class="`vba-${part.kind}`">{{ part.text }}</span></span></code></pre>
		<div class="vbe-pane-title">Immediate</div>
		<pre
			class="vbe-immediate"
		><code><span v-for="(line, i) in output" :key="i" class="vbe-line">{{ line }}</span></code></pre>
	</figure>
</template>

<style scoped>
.vbe {
	margin: 0;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 6px;
	background: var(--vi-chrome);
	overflow: hidden;
	box-shadow:
		0 1px 0 var(--vi-rule),
		0 18px 40px -24px rgba(18, 48, 122, 0.45);
	font-size: 13px;
}
.vbe-title {
	display: flex;
	align-items: center;
	justify-content: space-between;
	padding: 6px 10px;
	background: var(--vi-titlebar);
	color: #fff;
	font-weight: 500;
	font-size: 12.5px;
}
.vbe-controls {
	display: flex;
	gap: 5px;
}
.vbe-controls i {
	display: block;
	width: 11px;
	height: 11px;
	border: 1px solid rgba(255, 255, 255, 0.55);
	border-radius: 2px;
}
.vbe-combos {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 6px;
	padding: 6px;
	border-bottom: 1px solid var(--vi-rule);
}
.vbe-combo {
	position: relative;
	padding: 2px 22px 2px 6px;
	border: 1px solid var(--vi-rule-strong);
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-size: 12px;
	white-space: nowrap;
	overflow: hidden;
}
.vbe-combo::after {
	content: '';
	position: absolute;
	right: 6px;
	top: 50%;
	margin-top: -2px;
	border: 4px solid transparent;
	border-top-color: var(--vi-ink-2);
}
.vbe-code,
.vbe-immediate {
	margin: 0;
	padding: 10px 12px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-family: var(--vp-font-family-mono);
	font-size: 12.5px;
	line-height: 1.6;
	overflow-x: auto;
}
.vbe-line {
	display: block;
	min-height: 1.6em;
	white-space: pre;
}
.vbe-pane-title {
	padding: 4px 10px;
	border-top: 1px solid var(--vi-rule-strong);
	background: var(--vi-chrome);
	color: var(--vi-ink-2);
	font-size: 12px;
	font-weight: 500;
}
.vbe-immediate {
	min-height: 4.2em;
	border-top: 1px solid var(--vi-rule);
}
</style>
