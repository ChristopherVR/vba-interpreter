<script setup lang="ts">
import { withBase } from 'vitepress';
import { onUnmounted, ref } from 'vue';
import { data as hero } from '../hero.data';
import { shareHash } from '../playground/share';
import { data as status } from '../status.data';
import PipelineDiagram from './PipelineDiagram.vue';
import Landscape from './Landscape.vue';
import VbeWindow from './VbeWindow.vue';

const playground = withBase(`/playground${shareHash(hero.source, 'Main')}`);
const command = 'npm install vba-interpreter';
const feedback = ref('');
let timeout: ReturnType<typeof setTimeout>;
async function copy() {
	try {
		await navigator.clipboard.writeText(command);
		feedback.value = 'Copied!';
	} catch {
		feedback.value = 'Select and copy the command manually.';
	}
	clearTimeout(timeout);
	timeout = setTimeout(() => {
		feedback.value = '';
	}, 3000);
}
onUnmounted(() => clearTimeout(timeout));

const guides = [
	[
		'Inspect a module',
		'List procedures and find compile errors before running a macro.',
		'parsing',
	],
	['Connect your objects', 'Give a macro a spreadsheet it can read and change.', 'host-objects'],
	[
		'Set execution limits',
		'Cap memory and running time, or cancel a macro in a Worker.',
		'security',
	],
] as const;
</script>

<template>
	<div class="home">
		<section class="hero">
			<Landscape />
			<div class="wrap">
				<div class="intro">
					<h1>Run VBA macros<br />without Office.</h1>
					<p>
						Parse, inspect and run VBA in a sandbox. A TypeScript library for the browser, Node.js
						and Bun.
					</p>
					<div class="actions">
						<a class="start" :href="withBase('/guide/getting-started')">
							<svg viewBox="0 0 20 20" aria-hidden="true">
								<path d="M10 5Q6 2 2 4v12q4-2 8 1 4-3 8-1V4q-4-2-8 1v12" />
							</svg>
							Get started</a
						>
						<a :href="playground">
							<svg viewBox="0 0 20 20" aria-hidden="true">
								<path fill="currentColor" d="M5 3v14l11-7z" />
							</svg>
							Playground</a
						>
					</div>
					<div class="install">
						<code>{{ command }}</code>
						<button type="button" aria-label="Copy install command" @click="copy">
							<svg viewBox="0 0 20 20" aria-hidden="true">
								<rect x="7" y="7" width="10" height="11" rx="1.5" />
								<path d="M13 4V2H3v11h1" />
							</svg>
						</button>
						<span role="status">{{ feedback }}</span>
					</div>
				</div>
			</div>
		</section>

		<div class="wrap content">
			<section>
				<div class="section-head">
					<h2>
						<svg viewBox="0 0 32 32" aria-hidden="true" shape-rendering="crispEdges">
							<path fill="currentColor" d="M2 3h28v2h2v22h-2v2H2v-2H0V5h2z" />
							<path fill="var(--cloud-bar)" d="M2 5h28v4H2z" />
							<path fill="currentColor" d="M4 6h2v2H4zm4 0h2v2H8z" />
							<path
								fill="var(--phosphor)"
								d="M6 13h3v2h2v2h2v3h-2v2H9v2H6v-3h2v-2h2v-1H8v-2H6zm9 8h9v3h-9z"
							/></svg
						>Run your first macro
					</h2>
					<a :href="playground">Edit in playground <span aria-hidden="true">↗︎</span></a>
				</div>
				<VbeWindow />
			</section>
			<section>
				<h2>Work with your own macros</h2>
				<div class="guides">
					<a v-for="[label, text, link] in guides" :key="link" :href="withBase(`/guide/${link}`)">
						<h3>{{ label }} <span aria-hidden="true">↗︎</span></h3>
						<p>{{ text }}</p>
					</a>
				</div>
			</section>
			<section class="architecture">
				<h2>How it works</h2>
				<p>
					The interpreter checks the source once, then runs each macro against the objects you
					supply. To generate JavaScript instead, see
					<a href="https://christophervr.github.io/vba-to-js/">vba-to-js</a>.
				</p>
				<PipelineDiagram />
				<p class="status">
					{{ status.passing }} of {{ status.total }} conformance macros match the results from Excel
					{{ status.excel }}. <a :href="withBase('/guide/compatibility')">Check compatibility</a>
				</p>
			</section>
		</div>
	</div>
</template>
<style scoped src="./home.css"></style>
