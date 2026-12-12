<script setup lang="ts">
// The playground: the visitor's module runs in a Worker, so a runaway macro never freezes the
// page and Stop can always terminate it. The engine (playground/engine.ts) is tested with the
// documentation examples; this component only shows what the Worker reports. The code lives in
// the link's hash (playground/share.ts), so a link is the whole program and no server is involved.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { sharedClient } from '../playground/client';
import { PLAYGROUND_LIMITS } from '../playground/limits';
import type { Analysis, Inspection, Outcome, Question } from '../playground/protocol';
import { SAMPLES } from '../playground/samples';
import { readShareHash, shareHash } from '../playground/share';
import TreeView from './TreeView.vue';
import VbaDialog from './VbaDialog.vue';

const client = sharedClient();
const source = ref(SAMPLES[0]!.source);
const sample = ref(SAMPLES[0]!.name);
const analysis = ref<Analysis>({ macros: [], problems: [], tokens: [] });
const macro = ref('');
let wantedMacro: string | null = SAMPLES[0]!.macro;
const running = ref(false);
const printed = ref<string[]>([]);
const outcome = ref<Outcome | null>(null);
const question = ref<Question | null>(null);
const elapsed = ref(0);
const showInspector = ref(false);
const inspection = ref<Inspection | null>(null);
const copied = ref(false);
const editor = ref<HTMLTextAreaElement | null>(null);
const highlight = ref<HTMLElement | null>(null);

let answerQuestion: ((value: number | string | null) => void) | null = null;
let analyzeTimer: ReturnType<typeof setTimeout> | undefined;
let clock: ReturnType<typeof setInterval> | undefined;
let latest = 0;

async function analyze() {
	const ticket = ++latest;
	const text = source.value;
	const result = await client.analyze(text);
	if (ticket !== latest) return;
	analysis.value = result;
	const names = result.macros.map((m) => m.name);
	if (wantedMacro && names.includes(wantedMacro)) macro.value = wantedMacro;
	else if (!names.includes(macro.value)) macro.value = names[0] ?? '';
	wantedMacro = null;
	if (showInspector.value) inspection.value = await client.inspect(text);
}

watch(source, () => {
	clearTimeout(analyzeTimer);
	analyzeTimer = setTimeout(() => void analyze(), 150);
});
watch(showInspector, (on) => {
	if (on) void client.inspect(source.value).then((i) => (inspection.value = i));
});

function pickSample() {
	const s = SAMPLES.find((x) => x.name === sample.value);
	if (!s) return;
	wantedMacro = s.macro;
	source.value = s.source;
	if (location.hash) history.replaceState(null, '', location.pathname);
	printed.value = [];
	outcome.value = null;
}

async function run() {
	if (!macro.value || running.value) return;
	printed.value = [];
	outcome.value = null;
	running.value = true;
	const started = performance.now();
	elapsed.value = 0;
	clock = setInterval(() => (elapsed.value = performance.now() - started), 100);
	const result = await client.run(source.value, macro.value, {
		print: (line) => printed.value.push(line),
		ask: (q) =>
			new Promise((resolve) => {
				question.value = q;
				answerQuestion = resolve;
			}),
	});
	clearInterval(clock);
	outcome.value =
		result.status === 'cancel' && !result.ms
			? { ...result, ms: performance.now() - started }
			: result;
	running.value = false;
}

function stop() {
	client.stop();
	question.value = null;
	void analyze();
}

function answer(value: number | string | null) {
	question.value = null;
	answerQuestion?.(value);
	answerQuestion = null;
}

/** Puts the code in the address bar and copies the link. */
async function share() {
	const hash = shareHash(source.value, macro.value || undefined);
	history.replaceState(null, '', hash);
	try {
		await navigator.clipboard.writeText(location.href);
		copied.value = true;
		setTimeout(() => (copied.value = false), 2000);
	} catch {
		// The link is in the address bar even when the clipboard is unavailable.
	}
}

function loadFromHash() {
	const shared = readShareHash(location.hash);
	if (!shared) return false;
	wantedMacro = shared.macro;
	sample.value = '';
	source.value = shared.source;
	return true;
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

/** The tokens with their text, for the inspector (whitespace runs left out). */
const tokenList = computed(() =>
	analysis.value.tokens
		.map((t) => ({ kind: t.kind, text: source.value.slice(t.start, t.end) }))
		.filter((t) => t.text.trim() !== '')
		.slice(0, 600),
);

function syncScroll() {
	if (editor.value && highlight.value) {
		highlight.value.scrollTop = editor.value.scrollTop;
		highlight.value.scrollLeft = editor.value.scrollLeft;
	}
}

/** Tab indents four spaces, as the VBA editor does; Ctrl+Enter runs. */
function onKeydown(event: KeyboardEvent) {
	if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
		event.preventDefault();
		void run();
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
const formatMs = (ms: number) =>
	ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms).toLocaleString('en-US')} ms`;
const statusText = computed(() => {
	if (running.value) return question.value ? 'Waiting for your answer' : 'Running';
	const o = outcome.value;
	if (!o) return 'Ready';
	return `${STATUS[o.status]}${o.detail ? `: ${o.detail}` : ''}`;
});
const counters = computed(() => {
	if (running.value) return { steps: '...', time: formatMs(elapsed.value) };
	const o = outcome.value;
	if (!o) return null;
	return { steps: o.steps.toLocaleString('en-US'), time: formatMs(o.ms) };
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

function onHashChange() {
	if (loadFromHash()) void analyze();
}

onMounted(() => {
	loadFromHash();
	void analyze();
	window.addEventListener('hashchange', onHashChange);
});
onBeforeUnmount(() => {
	clearTimeout(analyzeTimer);
	clearInterval(clock);
	window.removeEventListener('hashchange', onHashChange);
	client.stop();
});
</script>

<template>
	<div class="pg">
		<div class="pg-bar">
			<label class="pg-field">
				<span>Example</span>
				<select v-model="sample" :disabled="running" @change="pickSample">
					<option v-if="!sample" value="">Your code</option>
					<option v-for="s in SAMPLES" :key="s.name" :value="s.name">{{ s.title }}</option>
				</select>
			</label>
			<label class="pg-field">
				<span>Macro</span>
				<select v-model="macro" :disabled="running">
					<option v-for="m in analysis.macros" :key="m.name" :value="m.name">
						{{ m.name }}{{ m.canRun ? '' : ' (cannot run)' }}
					</option>
				</select>
			</label>
			<button class="pg-run" type="button" :disabled="running || !macro" @click="run">Run</button>
			<button type="button" :disabled="!running" @click="stop">Stop</button>
			<span class="pg-spacer" />
			<button type="button" :aria-pressed="showInspector" @click="showInspector = !showInspector">
				Inspect
			</button>
			<button type="button" @click="share">{{ copied ? 'Link copied' : 'Share link' }}</button>
		</div>
		<div class="pg-statusbar" role="status">
			<span class="pg-status" :class="{ failed }">{{ statusText }}</span>
			<span v-if="counters" class="pg-counter"><b>{{ counters.steps }}</b> steps</span>
			<span v-if="counters" class="pg-counter"><b>{{ counters.time }}</b></span>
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

		<div v-if="showInspector" class="pg-inspector">
			<section>
				<div class="pg-pane-title">
					Parse tree<template v-if="inspection">
						({{ inspection.nodes.toLocaleString('en-US') }} nodes{{
							inspection.truncated ? ', cut off' : ''
						}})</template
					>
				</div>
				<div class="pg-inspect-body">
					<TreeView v-if="inspection" :node="inspection.tree" />
				</div>
			</section>
			<section>
				<div class="pg-pane-title">Diagnostics ({{ analysis.problems.length }})</div>
				<div class="pg-inspect-body">
					<p v-if="!analysis.problems.length" class="pg-empty">No problems.</p>
					<table v-else class="pg-list">
						<tbody>
							<tr v-for="(p, i) in analysis.problems" :key="i" :class="p.severity">
								<td>{{ p.line }}:{{ p.column }}</td>
								<td><code>{{ p.code }}</code></td>
								<td>{{ p.message }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>
			<section>
				<div class="pg-pane-title">Tokens ({{ tokenList.length }})</div>
				<div class="pg-inspect-body pg-tokens">
					<span v-for="(t, i) in tokenList" :key="i" class="pg-token" :title="t.kind">
						<span :class="`vba-${t.kind}`">{{ t.text }}</span><small>{{ t.kind }}</small>
					</span>
				</div>
			</section>
		</div>

		<p class="pg-note">
			Each run gets a fresh workbook and at most {{ limitsText }}. Ctrl+Enter runs the selected
			macro. <b>Share link</b> puts your code in the address: nothing leaves your browser.
		</p>

		<VbaDialog v-if="question" :question="question" @answer="answer" />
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
	border-radius: 12px 12px 0 0;
	background: var(--vi-chrome);
}
.pg-field {
	display: flex;
	align-items: center;
	gap: 6px;
	font-size: 14px;
}
.pg-field select {
	min-width: 140px;
	padding: 4px 8px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 6px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font: inherit;
}
.pg-bar button {
	padding: 5px 14px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 6px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-size: 14px;
	font-weight: 500;
}
.pg-bar .pg-run::before {
	content: '';
	display: inline-block;
	margin-right: 8px;
	border: 5px solid transparent;
	border-right: 0;
	border-left: 8px solid currentColor;
}
.pg-bar .pg-run {
	border-color: var(--vi-navy);
	background: var(--vi-navy);
	color: var(--vi-on-navy);
}
.pg-bar button:enabled:hover {
	border-color: var(--vp-c-brand-1);
}
.pg-bar .pg-run:enabled:hover {
	background: var(--vp-c-brand-2);
}
.pg-bar button:focus-visible {
	outline: 2px solid var(--vp-c-brand-1);
	outline-offset: 2px;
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
	border-radius: 0 0 12px 12px;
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
.pg-spacer {
	flex: 1 1 0;
}
.pg-bar button[aria-pressed='true'] {
	border-color: var(--vi-navy);
	color: var(--vi-navy);
	box-shadow: inset 0 -2px 0 var(--vi-navy);
}
.pg-statusbar {
	display: flex;
	flex-wrap: wrap;
	gap: 4px 18px;
	padding: 4px 10px;
	border: 1px solid var(--vi-rule-strong);
	border-bottom: 0;
	background: var(--vi-paper);
	font-size: 13px;
}
.pg-counter {
	color: var(--vi-ink-2);
	font-variant-numeric: tabular-nums;
}
.pg-counter b {
	color: var(--vi-ink);
	font-weight: 500;
}
.pg-inspector {
	display: grid;
	grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr);
	margin-top: 12px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 6px;
	overflow: hidden;
	background: var(--vi-paper);
}
.pg-inspector section + section {
	border-left: 1px solid var(--vi-rule-strong);
}
.pg-inspect-body {
	height: 320px;
	padding: 8px 10px;
	overflow: auto;
}
.pg-list {
	display: table !important;
	margin: 0 !important;
	border-collapse: collapse;
	font-size: 12.5px;
}
.pg-list tr {
	background: transparent !important;
}
.pg-list td {
	padding: 2px 6px !important;
	border: 0 !important;
	vertical-align: top;
}
.pg-list .error td:last-child {
	color: var(--vi-red);
}
.pg-tokens {
	display: flex;
	flex-wrap: wrap;
	align-content: flex-start;
	gap: 4px;
}
.pg-token {
	display: inline-flex;
	flex-direction: column;
	padding: 1px 6px;
	border: 1px solid var(--vi-rule);
	border-radius: 6px;
	font-family: var(--vp-font-family-mono);
	font-size: 12.5px;
	line-height: 1.35;
	white-space: pre;
}
.pg-token small {
	color: var(--vi-ink-3);
	font-family: var(--vp-font-family-base);
	font-size: 10.5px;
}
.pg button:focus-visible,
.pg select:focus-visible,
.pg input:focus-visible {
	outline: 2px solid var(--vi-navy);
	outline-offset: 2px;
}
@media (max-width: 760px) {
	.pg-main,
	.pg-inspector {
		grid-template-columns: minmax(0, 1fr);
	}
	.pg-inspector section + section {
		border-left: 0;
		border-top: 1px solid var(--vi-rule-strong);
	}
	.pg-inspect-body {
		height: auto;
		max-height: 260px;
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
