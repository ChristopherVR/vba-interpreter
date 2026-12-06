<script setup lang="ts">
// What happens when a macro touches a host object: one line of VBA becomes protocol calls on the
// objects you wrote. A sequence diagram in HTML, so it reflows and follows the colour scheme.
interface Message {
	readonly from: 1 | 2 | 3;
	readonly to: 1 | 2 | 3;
	readonly call: string;
	readonly note: string;
}

const steps: readonly Message[] = [
	{ from: 1, to: 2, call: 'Range("A1").Value = 5', note: 'The macro assigns to a cell.' },
	{
		from: 2,
		to: 3,
		call: 'get("Range", ["A1"])',
		note: 'Range is not declared in VBA, so the interpreter asks your global object.',
	},
	{ from: 3, to: 2, call: 'a Range object', note: 'You return a VbaObject for cell A1.' },
	{
		from: 2,
		to: 3,
		call: 'let("Value", [], 5)',
		note: 'The assignment becomes a let on that object.',
	},
	{ from: 3, to: 3, call: 'cells.set("A1", 5)', note: 'Your model stores the value.' },
];

const columns = (m: Message) =>
	m.from === m.to
		? `${m.from} / ${m.from + 1}`
		: `${Math.min(m.from, m.to)} / ${Math.max(m.from, m.to) + 1}`;
</script>

<template>
	<figure class="flow" aria-label="How one line of VBA reaches your host object">
		<div class="flow-grid">
			<div class="flow-lane" style="grid-column: 1">VBA macro</div>
			<div class="flow-lane" style="grid-column: 2">Interpreter</div>
			<div class="flow-lane flow-yours" style="grid-column: 3">Your host object</div>
			<div
				v-for="(m, i) in steps"
				:key="i"
				class="flow-msg"
				:class="{ back: m.to < m.from, self: m.to === m.from }"
				:style="{ gridColumn: columns(m), gridRow: i + 2 }"
			>
				<code>{{ m.call }}</code>
				<span class="flow-line" aria-hidden="true" />
				<span class="flow-note">{{ m.note }}</span>
			</div>
		</div>
	</figure>
</template>

<style scoped>
.flow {
	margin: 24px 0;
	padding: 12px 8px 4px;
	border: 1px solid var(--vi-rule);
	border-radius: 6px;
	background: var(--vi-paper);
}
.flow-grid {
	position: relative;
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	row-gap: 6px;
	/* The three lifelines. */
	background-image:
		linear-gradient(var(--vi-rule-strong), var(--vi-rule-strong)),
		linear-gradient(var(--vi-rule-strong), var(--vi-rule-strong)),
		linear-gradient(var(--vi-green), var(--vi-green));
	background-size:
		1px 100%,
		1px 100%,
		1px 100%;
	background-position:
		16.666% 0,
		50% 0,
		83.333% 0;
	background-repeat: no-repeat;
}
.flow-lane {
	grid-row: 1;
	justify-self: center;
	margin-bottom: 6px;
	padding: 4px 10px;
	border: 1px solid var(--vi-rule-strong);
	border-radius: 4px;
	background: var(--vi-chrome);
	color: var(--vi-ink);
	font-size: 13px;
	font-weight: 600;
	text-align: center;
}
.flow-yours {
	border-color: var(--vi-green);
}
.flow-msg {
	position: relative;
	display: flex;
	flex-direction: column;
	align-items: center;
	padding: 2px 25% 8px;
	text-align: center;
}
.flow-msg code {
	padding: 1px 6px;
	border-radius: 3px;
	background: var(--vi-paper);
	color: var(--vi-ink);
	font-size: 12px;
	white-space: nowrap;
}
.flow-line {
	position: relative;
	align-self: stretch;
	height: 10px;
	margin: 2px 0;
}
.flow-line::before {
	content: '';
	position: absolute;
	left: 0;
	right: 6px;
	top: 4px;
	border-top: 2px solid var(--vi-navy);
}
.flow-line::after {
	content: '';
	position: absolute;
	right: 0;
	top: 0;
	border: 5px solid transparent;
	border-left: 7px solid var(--vi-navy);
	border-right: 0;
}
.back .flow-line::before {
	left: 6px;
	right: 0;
	border-top-style: dashed;
}
.back .flow-line::after {
	right: auto;
	left: 0;
	border-left: 0;
	border-right: 7px solid var(--vi-navy);
}
.self {
	padding: 2px 4px 8px;
}
.self .flow-line {
	display: none;
}
.self code {
	margin-bottom: 4px;
	border: 1px solid var(--vi-green);
}
.flow-note {
	color: var(--vi-ink-2);
	font-size: 12.5px;
	line-height: 1.4;
	background: var(--vi-paper);
}
@media (max-width: 520px) {
	.flow-msg.self {
		grid-column: 2 / 4 !important;
		align-items: flex-end;
		padding-right: 4px;
	}
	.flow-msg.self code {
		white-space: nowrap;
	}
	.flow-msg {
		padding-left: 8%;
		padding-right: 8%;
	}
	.flow-msg code {
		white-space: normal;
		word-break: break-word;
	}
}
</style>
