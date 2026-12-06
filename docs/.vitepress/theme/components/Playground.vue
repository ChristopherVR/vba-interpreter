<script setup lang="ts">
// The playground: the visitor's module runs in a Worker, so a runaway macro never freezes the
// page and Stop can always terminate it. The engine (playground/engine.ts) is tested with the
// documentation examples; this component only shows what the Worker reports.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import start from '../playground/start.bas?raw';
import type { Analysis, FromWorker, Outcome, Question, ToWorker } from '../playground/protocol';
import { PLAYGROUND_LIMITS } from '../playground/limits';

const source = ref(start.replace(/\r\n/g, '\n'));
const analysis = ref<Analysis>({ macros: [], problems: [], tokens: [] });
const macro = ref('');
const running = ref(false);
const printed = ref<string[]>([]);
const outcome = ref<Outcome | null>(null);
const question = ref<(Question & { id: number }) | null>(null);
const answerText = ref('');
const editor = ref<HTMLTextAreaElement | null>(null);
const highlight = ref<HTMLElement | null>(null);
const dialogInput = ref<HTMLInputElement | null>(null);
const dialogFirst = ref<HTMLButtonElement[]>([]);

let worker: Worker | null = null;
let nextId = 1;
let analyzeTimer: ReturnType<typeof setTimeout> | undefined;
let latestAnalysis = 0;

function startWorker(): Worker {
	const w = new Worker(new URL('../playground/worker.ts', import.meta.url), { type: 'module' });
	w.onmessage = (event: MessageEvent<FromWorker>) => receive(event.data);
	return w;
}

function send(message: ToWorker) {
	worker ??= startWorker();
	worker.postMessage(message);
}

function receive(message: FromWorker) {
	switch (message.type) {
		case 'analysis':
			if (message.id !== latestAnalysis) return;
			analysis.value = message.analysis;
			if (!message.analysis.macros.some((m) => m.name === macro.value)) {
				macro.value = message.analysis.macros[0]?.name ?? '';
			}
			break;
		case 'print':
			printed.value.push(message.line);
			break;
		case 'ask':
			answerText.value = message.question.kind === 'inputbox' ? message.question.defaultText : '';
			question.value = { ...message.question, id: message.id };
			void nextTick(() => (dialogInput.value ?? dialogFirst.value[0])?.focus());
			break;
		case 'done':
			outcome.value = message.outcome;
			running.value = false;
			break;
	}
}

function analyze() {
	latestAnalysis = nextId++;
	send({ type: 'analyze', id: latestAnalysis, source: source.value });
}

watch(source, () => {
	clearTimeout(analyzeTimer);
	analyzeTimer = setTimeout(analyze, 150);
});

function run() {
	if (!macro.value || running.value) return;
	printed.value = [];
	outcome.value = null;
	running.value = true;
	send({ type: 'run', id: nextId++, source: source.value, macro: macro.value });
}

function stop() {
	worker?.terminate();
	worker = null;
	question.value = null;
	running.value = false;
	outcome.value = {
		status: 'cancel',
		detail: 'Stopped: the Worker was terminated.',
		cells: [],
		steps: 0,
	};
	analyze();
}

function answer(value: number | string | null) {
	const q = question.value;
	if (!q) return;
	question.value = null;
	send({ type: 'answer', id: q.id, value });
}

/** The buttons of a MsgBox, from the button-set part of its Buttons argument. */
const BUTTON_SETS: readonly (readonly [string, number][])[] = [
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
	question.value?.kind === 'msgbox'
		? (BUTTON_SETS[question.value.buttons & 7] ?? BUTTON_SETS[0]!)
		: [],
);
/** What Escape answers: Cancel when there is one, else the only button. */
function escape() {
	const q = question.value;
	if (!q) return;
	if (q.kind === 'inputbox') return answer(null);
	const set = buttons.value;
	answer(set.find(([label]) => label === 'Cancel')?.[1] ?? (set.length === 1 ? set[0]![1] : 0));
}

const escapeHtml = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The source as HTML coloured by the library's highlighter, drawn under the textarea. */
const highlighted = computed(() => {
	const text = source.value;
	let html = '';
	let at = 0;
	for (const t of analysis.value.tokens) {
		if (t.start < at || t.end > text.length) continue;
		html += escapeHtml(text.slice(at, t.start));
		html += `<span class="vba-${t.kind}">${escapeHtml(text.slice(t.start, t.end))}</span>`;
		at = t.end;
	}
	return `${html}${escapeHtml(text.slice(at))}\n`;
});

function syncScroll() {
	if (editor.value && highlight.value) {
		highlight.value.scrollTop = editor.value.scrollTop;
		highlight.value.scrollLeft = editor.value.scrollLeft;
	}
}

/** Tab indents four spaces, as the VBA editor does, instead of leaving the editor. */
function onKeydown(event: KeyboardEvent) {
	if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
		event.preventDefault();
		run();
		return;
	}
	if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.ctrlKey) return;
	const el = event.target as HTMLTextAreaElement;
	event.preventDefault();
	const { selectionStart: s, selectionEnd: e } = el;
	source.value = `${source.value.slice(0, s)}    ${source.value.slice(e)}`;
	void nextTick(() => el.setSelectionRange(s + 4, s + 4));
}

const STATUS: Record<Outcome['status'], string> = {
	completed: 'Finished',
	end: 'Ended (End statement)',
	stop: 'Stopped at a Stop statement',
	compile: 'Compile error',
	runtime: 'Run-time error',
	limit: 'Stopped by a limit',
	cancel: 'Cancelled',
};
const statusText = computed(() => {
	if (running.value) return question.value ? 'Waiting for your answer' : 'Running';
	const o = outcome.value;
	if (!o) return 'Ready';
	const steps = o.steps ? ` after ${o.steps.toLocaleString('en-US')} steps` : '';
	return `${STATUS[o.status]}${steps}${o.detail ? `: ${o.detail}` : ''}`;
});
const failed = computed(
	() => !!outcome.value && !['completed', 'end', 'stop'].includes(outcome.value.status),
);

/** The sheet the macro left: columns A to the last used, rows 1 to the last used. */
const sheet = computed(() => {
	const cells = outcome.value?.cells ?? [];
	const rows = Math.max(6, ...cells.map((c) => c.row));
	const cols = Math.max(4, ...cells.map((c) => c.column));
	const at = new Map(cells.map((c) => [`${c.row}:${c.column}`, c.text]));
	return {
		columns: Array.from({ length: cols }, (_, i) => String.fromCharCode(65 + i)),
		rows: Array.from({ length: rows }, (_, r) =>
			Array.from({ length: cols }, (_, c) => at.get(`${r + 1}:${c + 1}`) ?? ''),
		),
	};
});

const limitsText = `${PLAYGROUND_LIMITS.maxSteps.toLocaleString('en-US')} steps, ${
	PLAYGROUND_LIMITS.maxMillis / 1000
} seconds and ${PLAYGROUND_LIMITS.maxCallDepth} nested calls`;

onMounted(analyze);
onBeforeUnmount(() => {
	clearTimeout(analyzeTimer);
	worker?.terminate();
});
</script>

<template>
	<div class="pg">
		<div class="pg-bar">
			<label class="pg-macro">
				<span>Macro</span>
				<select v-model="macro" :disabled="running">
					<option v-for="m in analysis.macros" :key="m.name" :value="m.name">
						{{ m.name }}{{ m.canRun ? '' : ' (cannot run)' }}
					</option>
				</select>
			</label>
			<button class="pg-run" type="button" :disabled="running || !macro" @click="run">Run</button>
			<button class="pg-stop" type="button" :disabled="!running" @click="stop">Stop</button>
			<span class="pg-status" :class="{ failed }" role="status">{{ statusText }}</span>
		</div>

		<div class="pg-main">
			<div class="pg-editor-wrap">
				<div class="pg-pane-title">Module1 (Code)</div>
				<div class="pg-editor">
					<pre ref="highlight" class="pg-highlight" aria-hidden="true" v-html="highlighted" />
					<textarea
						ref="editor"
						v-model="source"
						class="pg-input"
						spellcheck="false"
						autocapitalize="off"
						autocomplete="off"
						aria-label="VBA source of Module1"
						@scroll="syncScroll"
						@keydown="onKeydown"
					/>
				</div>
				<ul v-if="analysis.problems.length" class="pg-problems">
					<li v-for="(p, i) in analysis.problems" :key="i" :class="p.severity">
						Line {{ p.line }}: {{ p.message }}
					</li>
				</ul>
			</div>

			<div class="pg-side">
				<div class="pg-pane-title">Sheet1</div>
				<div class="pg-sheet-scroll">
					<table class="pg-sheet">
						<thead>
							<tr>
								<th />
								<th v-for="c in sheet.columns" :key="c" scope="col">{{ c }}</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="(row, r) in sheet.rows" :key="r">
								<th scope="row">{{ r + 1 }}</th>
								<td v-for="(cell, c) in row" :key="c">{{ cell }}</td>
							</tr>
						</tbody>
					</table>
				</div>
				<div class="pg-pane-title">Immediate</div>
				<pre
					class="pg-immediate"
					aria-live="polite"
				><span v-for="(line, i) in printed" :key="i" class="pg-line">{{ line }}</span><span v-if="!printed.length" class="pg-empty">Debug.Print writes here.</span></pre>
			</div>
		</div>

		<p class="pg-note">
			Each run gets a fresh workbook and at most {{ limitsText }}. Ctrl+Enter runs the selected
			macro. Nothing leaves your browser.
		</p>

		<div v-if="question" class="pg-dialog-backdrop" @keydown.esc="escape">
			<div
				class="pg-dialog"
				role="dialog"
				aria-modal="true"
				:aria-label="question.title || 'VBAProject'"
			>
				<div class="pg-dialog-title">{{ question.title || 'VBAProject' }}</div>
				<form
					class="pg-dialog-body"
					@submit.prevent="answer(question.kind === 'inputbox' ? answerText : buttons[0]![1])"
				>
					<p>{{ question.prompt }}</p>
					<input
						v-if="question.kind === 'inputbox'"
						ref="dialogInput"
						v-model="answerText"
						type="text"
					/>
					<div class="pg-dialog-buttons">
						<template v-if="question.kind === 'inputbox'">
							<button type="submit">OK</button>
							<button type="button" @click="answer(null)">Cancel</button>
						</template>
						<template v-else>
							<button
								v-for="([label, value], i) in buttons"
								:key="label"
								ref="dialogFirst"
								:type="i === 0 ? 'submit' : 'button'"
								@click.prevent="answer(value)"
							>
								{{ label }}
							</button>
						</template>
					</div>
				</form>
			</div>
		</div>
	</div>
</template>

<style scoped>
.pg {
	margin: 20px 0 8px;
}
.pg-bar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 8px 10px;
	padding: 8px 10px;
	border: 1px solid var(--vi-rule-strong);
	border-bottom: 0;
	border-radius: 6px 6px 0 0;
	background: var(--vi-chrome);
}
.pg-macro {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 14px;
}
.pg-macro select {
	min-width: 140px;
	padding: 4px 8px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 3px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font: inherit;
}
.pg-bar button {
	padding: 5px 14px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 3px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-size: 14px;
	font-weight: 500;
}
.pg-bar .pg-run {
	border-color: var(--vi-navy);
	background: var(--vi-navy);
	color: var(--vi-on-navy);
}
.pg-bar button:disabled {
	opacity: 0.5;
	cursor: default;
}
.pg-status {
	flex: 1 1 220px;
	color: var(--vi-ink-2);
	font-size: 13.5px;
}
.pg-status.failed {
	color: var(--vi-red);
}
.pg-main {
	display: grid;
	grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr);
	border: 1px solid var(--vi-rule-strong);
	border-radius: 0 0 6px 6px;
	overflow: hidden;
}
.pg-pane-title {
	padding: 4px 10px;
	border-bottom: 1px solid var(--vi-rule);
	background: var(--vi-chrome);
	color: var(--vi-ink-2);
	font-size: 12.5px;
	font-weight: 500;
}
.pg-editor-wrap {
	display: flex;
	flex-direction: column;
	border-right: 1px solid var(--vi-rule-strong);
	min-width: 0;
}
.pg-editor {
	position: relative;
	height: 460px;
	background: var(--vi-paper);
}
.pg-highlight,
.pg-input {
	position: absolute;
	inset: 0;
	margin: 0;
	padding: 10px 12px;
	border: 0;
	font-family: var(--vp-font-family-mono);
	font-size: 13px;
	line-height: 1.6;
	tab-size: 4;
	white-space: pre;
	overflow: auto;
}
.pg-highlight {
	color: var(--vi-ink);
	pointer-events: none;
}
.pg-input {
	resize: none;
	background: transparent;
	color: transparent;
	caret-color: var(--vi-ink);
	outline: none;
}
.pg-input::selection {
	background: rgba(0, 0, 128, 0.25);
	color: transparent;
}
.pg-editor:focus-within {
	box-shadow: inset 0 0 0 2px var(--vi-navy);
}
.pg-problems {
	margin: 0 !important;
	padding: 6px 12px !important;
	list-style: none !important;
	border-top: 1px solid var(--vi-rule);
	background: var(--vi-paper);
	font-size: 13px;
}
.pg-problems li {
	margin: 2px 0 !important;
}
.pg-problems .error {
	color: var(--vi-red);
}
.pg-side {
	display: flex;
	flex-direction: column;
	min-width: 0;
	background: var(--vi-paper);
}
.pg-sheet-scroll {
	overflow: auto;
	max-height: 250px;
	border-bottom: 1px solid var(--vi-rule);
}
.pg-sheet {
	display: table !important;
	width: 100%;
	margin: 0 !important;
	border-collapse: collapse;
	font-size: 13px;
}
.pg-sheet th,
.pg-sheet td {
	padding: 3px 8px !important;
	border: 1px solid var(--vi-rule) !important;
	white-space: nowrap;
}
.pg-sheet th {
	background: var(--vi-chrome) !important;
	color: var(--vi-ink-2);
	font-weight: 500;
	text-align: center;
}
.pg-sheet tr {
	background: transparent !important;
}
.pg-sheet td {
	min-width: 56px;
	font-variant-numeric: tabular-nums;
}
.pg-immediate {
	flex: 1;
	min-height: 140px;
	margin: 0;
	padding: 10px 12px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-family: var(--vp-font-family-mono);
	font-size: 13px;
	line-height: 1.6;
	overflow: auto;
}
.pg-line {
	display: block;
	white-space: pre;
}
.pg-empty {
	color: var(--vi-ink-3);
}
.pg-note {
	margin: 10px 0 0 !important;
	color: var(--vi-ink-2);
	font-size: 13.5px;
}
.pg-dialog-backdrop {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: grid;
	place-items: center;
	padding: 16px;
	background: rgba(10, 20, 45, 0.35);
}
.pg-dialog {
	width: min(380px, 100%);
	border: 1px solid var(--vi-rule-strong);
	border-radius: 6px;
	background: var(--vi-paper);
	box-shadow: 0 20px 50px -20px rgba(0, 0, 0, 0.5);
	overflow: hidden;
}
.pg-dialog-title {
	padding: 6px 12px;
	background: var(--vi-titlebar);
	color: #fff;
	font-size: 13px;
	font-weight: 500;
}
.pg-dialog-body {
	padding: 14px 16px 14px;
}
.pg-dialog-body p {
	margin: 0 0 12px !important;
	white-space: pre-wrap;
}
.pg-dialog-body input {
	width: 100%;
	margin-bottom: 12px;
	padding: 5px 8px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 3px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font: inherit;
}
.pg-dialog-buttons {
	display: flex;
	justify-content: flex-end;
	gap: 8px;
}
.pg-dialog-buttons button {
	min-width: 76px;
	padding: 5px 12px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 3px;
	background: var(--vi-chrome);
	color: var(--vi-ink);
	font-size: 14px;
}
.pg-dialog-buttons button:first-child {
	border-color: var(--vi-navy);
}
.pg button:focus-visible,
.pg select:focus-visible,
.pg input:focus-visible {
	outline: 2px solid var(--vi-navy);
	outline-offset: 2px;
}
@media (max-width: 760px) {
	.pg-main {
		grid-template-columns: minmax(0, 1fr);
	}
	.pg-editor-wrap {
		border-right: 0;
		border-bottom: 1px solid var(--vi-rule-strong);
	}
	.pg-editor {
		height: 360px;
	}
}
</style>
