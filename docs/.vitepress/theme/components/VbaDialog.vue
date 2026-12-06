<script setup lang="ts">
// MsgBox and InputBox for macros run on the site: a small modal in the style of the VBA editor's
// dialogs. It answers with the button's VbMsgBoxResult, the text entered, or null for Cancel.
import { computed, nextTick, onMounted, ref } from 'vue';
import type { Question } from '../playground/protocol';

const props = defineProps<{ question: Question }>();
const emit = defineEmits<{ answer: [value: number | string | null] }>();

const text = ref(props.question.kind === 'inputbox' ? props.question.defaultText : '');
const input = ref<HTMLInputElement | null>(null);
const first = ref<HTMLButtonElement[]>([]);

/** The buttons of a MsgBox, from the button-set part of its Buttons argument. */
const BUTTON_SETS: readonly (readonly (readonly [string, number])[])[] = [
	[['OK', 1]],
	[
		['OK', 1],
		['Cancel', 2],
	],
	[
		['Abort', 3],
		['Retry', 4],
		['Ignore', 5],
	],
	[
		['Yes', 6],
		['No', 7],
		['Cancel', 2],
	],
	[
		['Yes', 6],
		['No', 7],
	],
	[
		['Retry', 4],
		['Cancel', 2],
	],
];

const buttons = computed(() =>
	props.question.kind === 'msgbox'
		? (BUTTON_SETS[props.question.buttons & 7] ?? BUTTON_SETS[0]!)
		: [],
);

/** Escape answers Cancel when there is one, else the only button. */
function escape() {
	if (props.question.kind === 'inputbox') return emit('answer', null);
	const set = buttons.value;
	emit(
		'answer',
		set.find(([label]) => label === 'Cancel')?.[1] ?? (set.length === 1 ? set[0]![1] : 0),
	);
}

function submit() {
	emit('answer', props.question.kind === 'inputbox' ? text.value : (buttons.value[0]?.[1] ?? 1));
}

onMounted(() => void nextTick(() => (input.value ?? first.value[0])?.focus()));
</script>

<template>
	<div class="vd-backdrop" @keydown.esc="escape">
		<div class="vd" role="dialog" aria-modal="true" :aria-label="question.title || 'VBAProject'">
			<div class="vd-title">{{ question.title || 'VBAProject' }}</div>
			<form class="vd-body" @submit.prevent="submit">
				<p>{{ question.prompt }}</p>
				<input v-if="question.kind === 'inputbox'" ref="input" v-model="text" type="text" />
				<div class="vd-buttons">
					<template v-if="question.kind === 'inputbox'">
						<button type="submit">OK</button>
						<button type="button" @click="emit('answer', null)">Cancel</button>
					</template>
					<template v-else>
						<button
							v-for="([label, value], i) in buttons"
							:key="label"
							ref="first"
							:type="i === 0 ? 'submit' : 'button'"
							@click.prevent="emit('answer', value)"
						>
							{{ label }}
						</button>
					</template>
				</div>
			</form>
		</div>
	</div>
</template>

<style scoped>
.vd-backdrop {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: grid;
	place-items: center;
	padding: 16px;
	background: rgba(10, 20, 45, 0.35);
}
.vd {
	width: min(380px, 100%);
	border: 1px solid var(--vi-rule-strong);
	border-radius: 6px;
	background: var(--vi-paper);
	box-shadow: 0 20px 50px -20px rgba(0, 0, 0, 0.5);
	overflow: hidden;
}
.vd-title {
	padding: 6px 12px;
	background: var(--vi-titlebar);
	color: #fff;
	font-size: 13px;
	font-weight: 500;
}
.vd-body {
	padding: 14px 16px;
}
.vd-body p {
	margin: 0 0 12px !important;
	white-space: pre-wrap;
}
.vd-body input {
	width: 100%;
	margin-bottom: 12px;
	padding: 5px 8px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 3px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font: inherit;
}
.vd-buttons {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}
.vd-buttons button {
	min-width: 76px;
	padding: 5px 12px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 3px;
	background: var(--vi-chrome);
	color: var(--vi-ink);
	font-size: 14px;
}
.vd-buttons button:first-child {
	border-color: var(--vi-navy);
}
.vd button:focus-visible,
.vd input:focus-visible {
	outline: 2px solid var(--vi-navy);
	outline-offset: 2px;
}
</style>
