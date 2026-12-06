// The limits every playground run gets: generous for a demo, small enough to stop a runaway.
// Kept apart from the engine so the page can show them without loading the interpreter.
export const PLAYGROUND_LIMITS = { maxSteps: 2_000_000, maxMillis: 120_000, maxCallDepth: 500 };
