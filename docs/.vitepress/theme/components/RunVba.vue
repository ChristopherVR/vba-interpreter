<script setup lang="ts">
// The Run control under a complete VBA module in the guide. It runs the module's Main in the
// page's VBA Worker (started on the first click), shows what Debug.Print printed and how the run
// ended, and links to the playground with the code in the link. The documentation tests run the
// same modules through the same engine, so the result matches the output shown beside the code.
import { computed, ref } from 'vue';
import { withBase } from 'vitepress';
import { sharedClient } from '../playground/client';
import type { Outcome, Question } from '../playground/protocol';
import { shareHash } from '../playground/share';
import VbaDialog from './VbaDialog.vue';

const props = defineProps<{ code: string; macro?: string }>();

const source = computed(() => decodeURIComponent(props.code));
const macro = computed(() => props.macro ?? 'Main');
const running = ref(false);
const printed = ref<string[]>([]);
const outcome = ref<Outcome | null>(null);
const question = ref<Question | null>(null);
let answer: ((value: number | string | null) => void) | null = null;

const playgroundLink = computed(() =>
	withBase(`/playground${shareHash(source.value, macro.value)}`),
);

async function run() {
	if (running.value) return stop();
	running.value = true;
	printed.value = [];
	outcome.value = null;
	outcome.value = await sharedClient().run(source.value, macro.value, {
		print: (line) => printed.value.push(line),
		ask: (q) =>
			new Promise((resolve) => {
				question.value = q;
				answer = resolve;
			}),
	});
	running.value = false;
}

function stop() {
	sharedClient().stop();
	question.value = null;
}

function onAnswer(value: number | string | null) {
	question.value = null;
	answer?.(value);
	answer = null;
}

const summary = computed(() => {
	const o = outcome.value;
	if (!o) return '';
	const cost = `${o.steps.toLocaleString('en-US')} steps, ${o.ms < 10 ? o.ms.toFixed(1) : Math.round(o.ms)} ms`;
	return o.status === 'completed' ? `Finished: ${cost}` : `${o.detail || o.status} (${cost})`;
});
</script>

<template>
	<div class="run-vba">
		<div class="run-vba-bar">
			<button type="button" class="run-vba-button" :aria-pressed="running" @click="run">
				{{ running ? 'Stop' : `Run ${macro}` }}
			</button>
			<a class="run-vba-open" :href="playgroundLink">Open in playground</a>
			<span
				v-if="summary"
				class="run-vba-summary"
				:class="{ failed: outcome && outcome.status !== 'completed' }"
			>
				{{ summary }}
			</span>
		</div>
		<pre
			v-if="printed.length || outcome"
			class="run-vba-output"
			aria-live="polite"
		><span v-for="(line, i) in printed" :key="i" class="run-vba-line">{{ line }}</span><span v-if="!printed.length" class="run-vba-empty">Nothing printed.</span></pre>
		<VbaDialog v-if="question" :question="question" @answer="onAnswer" />
	</div>
</template>

<style scoped>
.run-vba {
	margin: -8px 0 16px;
}
.run-vba-bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 14px;
	font-size: 13.5px;
}
.run-vba-button {
	padding: 3px 12px;
	border: 1px solid var(--vi-navy);
	border-radius: 3px;
	background: var(--vi-navy);
	color: var(--vi-on-navy);
	font-weight: 500;
}
.run-vba-button[aria-pressed='true'] {
	background: var(--vi-paper);
	color: var(--vi-navy);
}
.run-vba-button:focus-visible,
.run-vba-open:focus-visible {
	outline: 2px solid var(--vi-navy);
	outline-offset: 2px;
}
.run-vba-open {
	color: var(--vi-link);
	font-weight: 500;
}
.run-vba-summary {
	color: var(--vi-ink-2);
}
.run-vba-summary.failed {
	color: var(--vi-red);
}
.run-vba-output {
	margin: 8px 0 0;
	padding: 8px 12px;
	border: 1px solid var(--vi-rule-strong);
	border-left: 3px solid var(--vi-green);
	border-radius: 0 4px 4px 0;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-family: var(--vp-font-family-mono);
	font-size: 13px;
	line-height: 1.6;
	overflow-x: auto;
}
.run-vba-line {
	display: block;
	white-space: pre;
}
.run-vba-empty {
	color: var(--vi-ink-3);
}
</style>
