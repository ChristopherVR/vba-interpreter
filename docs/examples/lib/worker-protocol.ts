// The message protocol of a VBA Worker: the page sends the project and the macro to run, the
// Worker answers with each Debug.Print line and then the outcome. Only plain data crosses the
// boundary: values are sent as text, never as objects.
import {
	createInterpreter,
	type VbaExecLimits,
	type VbaRunStatus,
	type VbaSourceModule,
} from 'vba-interpreter';
import { toStr } from 'vba-interpreter/runtime';

export interface RunRequest {
	readonly modules: readonly VbaSourceModule[];
	readonly macro: string;
	readonly limits?: Partial<VbaExecLimits>;
}

export type WorkerMessage =
	| { readonly type: 'print'; readonly line: string }
	| {
			readonly type: 'done';
			readonly status: VbaRunStatus;
			readonly value?: string;
			readonly error?: string;
			readonly message?: string;
	  };

/** Runs one request inside the Worker, posting messages back to the page. */
export async function handleRunRequest(
	request: RunRequest,
	post: (message: WorkerMessage) => void,
): Promise<void> {
	const program = createInterpreter({
		modules: request.modules,
		limits: { maxMillis: 5_000, ...request.limits },
		session: { debug: { print: (line) => post({ type: 'print', line }) } },
	});
	try {
		const r = await program.run(request.macro);
		post({
			type: 'done',
			status: r.status,
			...(r.value && r.value.vt !== 9 ? { value: toStr(r.value) } : {}),
			...(r.error ? { error: `${r.error.number}: ${r.error.description}` } : {}),
			...(r.message ? { message: r.message } : {}),
		});
	} finally {
		program.dispose();
	}
}
