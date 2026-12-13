import { toInt } from './coerce';
import type { VbaEnv } from './env';
import { given, type Value } from './value';

/** Excel coerces Due to a signed Integer before choosing end (0) or beginning (nonzero). */
export const dueArg = (value: Value | undefined, env: VbaEnv): 0 | 1 =>
	given(value) && toInt(value, env) !== 0 ? 1 : 0;
