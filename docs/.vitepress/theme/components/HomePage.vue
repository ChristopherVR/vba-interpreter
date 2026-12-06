<script setup lang="ts">
// The home page: what the library does, shown with a real macro in an editor-style window (a
// tested example, coloured by the library's own highlighter), then where to go next.
import { withBase } from 'vitepress';
import { data as hero } from '../hero.data';
import { shareHash } from '../playground/share';
import { data as status } from '../status.data';
import PipelineDiagram from './PipelineDiagram.vue';
import VbeWindow from './VbeWindow.vue';

/** The playground, opened on this page's module. */
const tryHero = withBase(`/playground${shareHash(hero.source, 'Main')}`);

const uses = [
	{
		title: 'Inspect macros before you trust a file',
		text: 'List the procedures of every module, see which run on their own when a document opens (Auto_Open, Workbook_Open), and get compile errors in the VBA editor’s wording.',
		link: '/guide/parsing',
		more: 'Parsing and inspecting',
	},
	{
		title: 'Run macros against your own objects',
		text: 'Model Range("A1").Value, a Document or anything else in TypeScript. MsgBox, InputBox and Debug.Print go to your UI.',
		link: '/guide/host-objects',
		more: 'Give macros your objects',
	},
	{
		title: 'Keep untrusted code contained',
		text: 'Every run has step, time, memory and call depth limits and can be cancelled. Files, processes, the registry and the network are refused with the error VBA users know.',
		link: '/guide/security',
		more: 'Keep untrusted macros safe',
	},
];

const path = [
	{
		title: 'What it is',
		text: 'When this library fits, and when it does not.',
		link: '/guide/introduction',
	},
	{
		title: 'Your first macro',
		text: 'Parse a module and run a macro in five minutes.',
		link: '/guide/getting-started',
	},
	{
		title: 'Give macros your objects',
		text: 'Write a small spreadsheet the macro can change.',
		link: '/guide/host-objects',
	},
	{
		title: 'Keep untrusted macros safe',
		text: 'Limits, cancelling, and running in a Worker.',
		link: '/guide/security',
	},
];
</script>

<template>
	<div class="home">
		<section class="home-hero">
			<div class="home-intro">
				<h1>Run VBA macros without Office</h1>
				<p class="home-lead">
					vba-interpreter reads Visual Basic for Applications source code, tells you what it does,
					and runs it against objects you provide. It is a TypeScript library for Node, Bun and the
					browser, with no <code>eval</code>, no file system and no network.
				</p>
				<div class="home-actions">
					<a class="home-button primary" :href="withBase('/guide/getting-started')"
						>Run your first macro</a
					>
					<a class="home-button" :href="tryHero">Try it in the browser</a>
				</div>
				<p class="home-install"><code>npm install vba-interpreter</code></p>
			</div>
			<div class="home-window">
				<VbeWindow
					title="Module1 (Code)"
					procedure="Main"
					:lines="hero.lines"
					:output="hero.output"
				/>
				<p class="home-window-note">
					This module and its output are a tested example, coloured by the library’s own
					highlighter.
				</p>
			</div>
		</section>

		<section class="home-uses" aria-labelledby="uses-title">
			<h2 id="uses-title">What you can do with it</h2>
			<div class="home-uses-grid">
				<div v-for="use in uses" :key="use.title" class="home-use">
					<h3>{{ use.title }}</h3>
					<p>{{ use.text }}</p>
					<a :href="withBase(use.link)">{{ use.more }}</a>
				</div>
			</div>
		</section>

		<section class="home-fit" aria-labelledby="fit-title">
			<h2 id="fit-title">How it fits together</h2>
			<p>
				You give it module text and your objects. It parses and checks the code once, then runs one
				macro at a time inside the limits you set.
			</p>
			<PipelineDiagram />
		</section>

		<section class="home-path" aria-labelledby="path-title">
			<h2 id="path-title">Learn it in four steps</h2>
			<ol>
				<li v-for="step in path" :key="step.link">
					<a :href="withBase(step.link)">{{ step.title }}</a>
					<span>{{ step.text }}</span>
				</li>
			</ol>
			<p class="home-status">
				{{ status.passing }} of {{ status.total }} conformance macros give exactly the output Excel
				{{ status.excel }} gave.
				<a :href="withBase('/guide/compatibility')">What is supported</a>
			</p>
		</section>
	</div>
</template>

<style scoped>
.home {
	max-width: 1152px;
	margin: 0 auto;
	padding: 48px 24px 80px;
}
.home-hero {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
	gap: 48px;
	align-items: center;
}
.home-intro h1 {
	margin: 0;
	color: var(--vi-ink);
	font-size: clamp(2.1rem, 4.4vw, 3.15rem);
	font-weight: 600;
	line-height: 1.08;
	letter-spacing: -0.02em;
}
.home-lead {
	max-width: 34em;
	margin: 20px 0 0;
	color: var(--vi-ink-2);
	font-size: 1.12rem;
	line-height: 1.65;
}
.home-lead code,
.home-install code {
	font-size: 0.9em;
}
.home-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 10px;
	margin-top: 28px;
}
.home-button {
	display: inline-block;
	padding: 9px 18px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 4px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-weight: 500;
	text-decoration: none;
}
.home-button:hover {
	border-color: var(--vi-navy);
}
.home-button.primary {
	border-color: var(--vi-navy);
	background: var(--vi-navy);
	color: var(--vi-on-navy);
}
.home-button.primary:hover {
	background: var(--vi-navy-hover);
}
.home-button:focus-visible,
.home a:focus-visible {
	outline: 2px solid var(--vi-navy);
	outline-offset: 2px;
}
.home-install {
	margin: 18px 0 0;
	color: var(--vi-ink-2);
}
.home-install code {
	padding: 4px 8px;
	border: 1px solid var(--vi-rule);
	border-radius: 3px;
	background: var(--vi-chrome);
	color: var(--vi-ink);
	font-family: var(--vp-font-family-mono);
}
.home-window-note {
	margin: 10px 2px 0;
	color: var(--vi-ink-3);
	font-size: 12.5px;
}
.home h2 {
	margin: 0 0 8px;
	color: var(--vi-ink);
	font-size: 1.45rem;
	font-weight: 600;
	letter-spacing: -0.01em;
}
.home section + section {
	margin-top: 64px;
}
.home-uses-grid {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 28px;
	margin-top: 16px;
}
.home-use {
	padding-top: 14px;
	border-top: 2px solid var(--vi-navy);
}
.home-use h3 {
	margin: 0 0 8px;
	color: var(--vi-ink);
	font-size: 1.05rem;
	font-weight: 600;
	line-height: 1.35;
}
.home-use p {
	margin: 0 0 10px;
	color: var(--vi-ink-2);
	line-height: 1.6;
}
.home a {
	color: var(--vi-link);
	font-weight: 500;
}
.home-fit > p {
	max-width: 44em;
	margin: 0;
	color: var(--vi-ink-2);
	line-height: 1.6;
}
.home-path ol {
	display: grid;
	grid-template-columns: repeat(4, minmax(0, 1fr));
	gap: 20px;
	margin: 18px 0 0;
	padding: 0;
	list-style: none;
	counter-reset: step;
}
.home-path li {
	counter-increment: step;
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding-left: 40px;
	position: relative;
}
.home-path li::before {
	content: counter(step);
	position: absolute;
	left: 0;
	top: -1px;
	width: 28px;
	height: 28px;
	border: 1.5px solid var(--vi-navy);
	border-radius: 50%;
	color: var(--vi-navy);
	font-weight: 600;
	font-size: 14px;
	line-height: 25px;
	text-align: center;
}
.home-path li span {
	color: var(--vi-ink-2);
	font-size: 14px;
	line-height: 1.5;
}
.home-status {
	margin: 36px 0 0;
	padding-top: 16px;
	border-top: 1px solid var(--vi-rule);
	color: var(--vi-ink-2);
}
.home-status a {
	margin-left: 6px;
}
@media (max-width: 960px) {
	.home-hero {
		grid-template-columns: minmax(0, 1fr);
		gap: 32px;
	}
	.home-path ol {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}
@media (max-width: 640px) {
	.home {
		padding-top: 28px;
	}
	.home-uses-grid,
	.home-path ol {
		grid-template-columns: minmax(0, 1fr);
	}
}
</style>
