// The page side of the VBA Worker: requests by id, printed lines and dialogs routed to the run
// that produced them. The Worker starts on the first request, so a page that never runs VBA never
// loads the interpreter.
import type { Analysis, FromWorker, Inspection, Outcome, Question, ToWorker } from './protocol';

/** What a run needs from the page: where printed lines go and how to ask the visitor. */
export interface RunHandlers {
	readonly print: (line: string) => void;
	readonly ask: (question: Question) => Promise<number | string | null>;
}

type Pending =
	| { readonly kind: 'analysis'; readonly resolve: (a: Analysis) => void }
	| { readonly kind: 'inspection'; readonly resolve: (i: Inspection) => void }
	| {
			readonly kind: 'run';
			readonly resolve: (o: Outcome) => void;
			readonly handlers: RunHandlers;
	  };

/** The outcome a run reports when the Worker was terminated under it. */
export const STOPPED: Outcome = {
	status: 'cancel',
	detail: 'Stopped: the Worker was terminated.',
	cells: [],
	steps: 0,
	ms: 0,
};

export class VbaWorkerClient {
	private worker: Worker | null = null;
	private nextId = 1;
	private readonly pending = new Map<number, Pending>();

	analyze(source: string): Promise<Analysis> {
		return new Promise((resolve) =>
			this.send({ type: 'analyze', id: this.track({ kind: 'analysis', resolve }), source }),
		);
	}

	inspect(source: string): Promise<Inspection> {
		return new Promise((resolve) =>
			this.send({ type: 'inspect', id: this.track({ kind: 'inspection', resolve }), source }),
		);
	}

	run(source: string, macro: string, handlers: RunHandlers): Promise<Outcome> {
		return new Promise((resolve) =>
			this.send({ type: 'run', id: this.track({ kind: 'run', resolve, handlers }), source, macro }),
		);
	}

	/** Terminates the Worker: every run in progress ends as stopped; a new Worker starts on demand. */
	stop(): void {
		this.worker?.terminate();
		this.worker = null;
		for (const p of this.pending.values()) if (p.kind === 'run') p.resolve(STOPPED);
		this.pending.clear();
	}

	private track(p: Pending): number {
		const id = this.nextId++;
		this.pending.set(id, p);
		return id;
	}

	private send(message: ToWorker): void {
		if (!this.worker) {
			this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
			this.worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(event.data);
		}
		this.worker.postMessage(message);
	}

	private receive(message: FromWorker): void {
		if (message.type === 'ask') {
			const p = this.pending.get(message.run);
			if (p?.kind !== 'run') return;
			void p.handlers
				.ask(message.question)
				.then((value) => this.send({ type: 'answer', id: message.id, value }));
			return;
		}
		const p = this.pending.get(message.id);
		if (!p) return;
		if (message.type === 'print') {
			if (p.kind === 'run') p.handlers.print(message.line);
			return;
		}
		this.pending.delete(message.id);
		if (message.type === 'analysis' && p.kind === 'analysis') p.resolve(message.analysis);
		else if (message.type === 'inspection' && p.kind === 'inspection')
			p.resolve(message.inspection);
		else if (message.type === 'done' && p.kind === 'run') p.resolve(message.outcome);
	}
}

let shared: VbaWorkerClient | null = null;

/** One Worker for every Run button of a page. */
export const sharedClient = (): VbaWorkerClient => (shared ??= new VbaWorkerClient());
