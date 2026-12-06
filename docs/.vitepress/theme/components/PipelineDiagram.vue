<script setup lang="ts">
// How the pieces fit: source text is parsed, bound and run against the host's objects, inside
// the limits of one run. Plain HTML, so it reflows on a phone and follows the colour scheme.
import { withBase } from 'vitepress';
</script>

<template>
	<figure class="pipe" aria-label="How vba-interpreter runs a macro">
		<ol class="pipe-steps">
			<li class="pipe-box pipe-yours">
				<strong>Your VBA source</strong>
				<span>Module text: standard, class and document modules</span>
			</li>
			<li class="pipe-arrow" aria-hidden="true" />
			<li class="pipe-box">
				<strong>Parse</strong>
				<span>Syntax tree and problems in the editor's wording</span>
				<a :href="withBase('/api/lang/')"><code>/lang</code></a>
			</li>
			<li class="pipe-arrow" aria-hidden="true" />
			<li class="pipe-box">
				<strong>Bind</strong>
				<span>What every name means; compile errors</span>
				<a :href="withBase('/api/semantic/')"><code>/semantic</code></a>
			</li>
			<li class="pipe-arrow pipe-arrow-last" aria-hidden="true" />
			<li class="pipe-sandbox">
				<div class="pipe-sandbox-label">One run, inside its limits</div>
				<div class="pipe-sandbox-body">
					<div class="pipe-box">
						<strong>Run</strong>
						<span>VBA's values, operators and library</span>
						<a :href="withBase('/api/interp/')"><code>/interp</code></a>
						<a :href="withBase('/api/runtime/')"><code>/runtime</code></a>
					</div>
					<div class="pipe-exchange" aria-hidden="true"><i /><i /></div>
					<div class="pipe-box pipe-yours">
						<strong>Your objects</strong>
						<span><code>Range</code>, <code>Document</code>, anything you model</span>
					</div>
				</div>
				<div class="pipe-sandbox-foot">
					Steps, time, call depth and memory are capped; a signal cancels. No file system, network
					or <code>eval</code>.
				</div>
			</li>
		</ol>
		<figcaption>
			Boxes outlined in green are yours. <code>MsgBox</code>, <code>InputBox</code> and
			<code>Debug.Print</code> reach your UI through the session.
		</figcaption>
	</figure>
</template>

<style scoped>
.pipe {
	margin: 28px 0;
	container-type: inline-size;
}
.pipe-steps {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 22px minmax(0, 1fr) 22px minmax(0, 1fr) 22px minmax(
			0,
			2.4fr
		);
	align-items: stretch;
	gap: 0;
	margin: 0 !important;
	padding: 0 !important;
	list-style: none !important;
}
.pipe-steps > li {
	margin: 0 !important;
}
.pipe-steps > .pipe-box {
	align-self: center;
}
.pipe-box {
	display: flex;
	flex-direction: column;
	gap: 4px;
	padding: 10px 12px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 4px;
	background: var(--vi-paper);
	font-size: 13px;
	line-height: 1.45;
}
.pipe-box strong {
	color: var(--vi-ink);
	font-size: 14px;
}
.pipe-box span {
	color: var(--vi-ink-2);
}
.pipe-box a {
	font-size: 12px;
	text-decoration: none;
}
.pipe-box code,
.pipe-sandbox-foot code,
figcaption code {
	font-size: 0.92em;
}
.pipe-yours {
	border-color: var(--vi-green);
	border-left-width: 3px;
}
.pipe-arrow {
	position: relative;
	align-self: center;
	height: 12px;
}
.pipe-arrow::before {
	content: '';
	position: absolute;
	left: 3px;
	right: 7px;
	top: 5px;
	border-top: 2px solid var(--vi-navy);
}
.pipe-arrow::after {
	content: '';
	position: absolute;
	right: 1px;
	top: 1px;
	border: 5px solid transparent;
	border-left: 7px solid var(--vi-navy);
	border-right: 0;
}
.pipe-sandbox {
	display: flex;
	flex-direction: column;
	gap: 8px;
	padding: 8px 10px 10px;
	border: 1.5px dashed var(--vi-navy);
	border-radius: 6px;
	background: var(--vi-navy-soft);
}
.pipe-sandbox-label {
	color: var(--vi-navy);
	font-size: 12.5px;
	font-weight: 600;
}
.pipe-sandbox-body {
	display: grid;
	grid-template-columns: minmax(0, 1fr) 26px minmax(0, 1fr);
	align-items: stretch;
}
.pipe-exchange {
	display: flex;
	flex-direction: column;
	justify-content: center;
	gap: 6px;
	padding: 0 3px;
}
.pipe-exchange i {
	display: block;
	height: 0;
	border-top: 2px solid var(--vi-navy);
	position: relative;
}
.pipe-exchange i:first-child::after,
.pipe-exchange i:last-child::before {
	content: '';
	position: absolute;
	top: -6px;
	border: 5px solid transparent;
}
.pipe-exchange i:first-child::after {
	right: -2px;
	border-left: 6px solid var(--vi-navy);
	border-right: 0;
}
.pipe-exchange i:last-child::before {
	left: -2px;
	border-right: 6px solid var(--vi-navy);
	border-left: 0;
}
.pipe-sandbox-foot {
	color: var(--vi-ink-2);
	font-size: 12.5px;
	line-height: 1.45;
}
figcaption {
	margin-top: 10px;
	color: var(--vi-ink-2);
	font-size: 13px;
}

/* In a guide page's column: the three steps on one row, the run below them. */
@container (max-width: 900px) {
	.pipe-steps {
		grid-template-columns: minmax(0, 1fr) 22px minmax(0, 1fr) 22px minmax(0, 1fr);
	}
	.pipe-steps > .pipe-box {
		align-self: stretch;
	}
	.pipe-sandbox,
	.pipe-arrow-last {
		grid-column: 1 / -1;
	}
	.pipe-arrow-last {
		height: 24px;
		width: 12px;
		justify-self: center;
	}
	.pipe-arrow-last::before {
		left: 5px;
		right: auto;
		top: 2px;
		bottom: 7px;
		border-top: 0;
		border-left: 2px solid var(--vi-navy);
	}
	.pipe-arrow-last::after {
		right: auto;
		left: 1px;
		top: auto;
		bottom: 0;
		border: 5px solid transparent;
		border-top: 7px solid var(--vi-navy);
		border-bottom: 0;
	}
}
/* Narrow: one column, every arrow pointing down. */
@container (max-width: 560px) {
	.pipe-steps {
		grid-template-columns: minmax(0, 1fr);
	}
	.pipe-arrow {
		height: 24px;
		width: 12px;
		justify-self: center;
	}
	.pipe-arrow::before {
		left: 5px;
		right: auto;
		top: 2px;
		bottom: 7px;
		border-top: 0;
		border-left: 2px solid var(--vi-navy);
	}
	.pipe-arrow::after {
		right: auto;
		left: 1px;
		top: auto;
		bottom: 0;
		border: 5px solid transparent;
		border-top: 7px solid var(--vi-navy);
		border-bottom: 0;
	}
}
@container (max-width: 420px) {
	.pipe-sandbox-body {
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
	}
	.pipe-exchange {
		display: none;
	}
}
</style>
