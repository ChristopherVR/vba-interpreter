// Observed on desktop Excel 16.0.20625: an empty character list `[]` matches the zero-length
// string anywhere in the pattern (including at the end of the subject), while `[!]` matches the
// literal character `!`.
import { describe, expect, it } from 'vitest';
import { likeMatch } from './like';

describe('Like empty character list', () => {
	it('matches zero characters anywhere in the subject', () => {
		expect(likeMatch('', '[]')).toBe(true);
		expect(likeMatch('a', '[]')).toBe(false);
		expect(likeMatch('a', 'a[]')).toBe(true);
		expect(likeMatch('ab', 'a[]b')).toBe(true);
		expect(likeMatch('', '[][]')).toBe(true);
		expect(likeMatch('', '[!]')).toBe(false);
		expect(likeMatch('!', '[!]')).toBe(true);
		expect(likeMatch('a', '[!]')).toBe(false);
	});
});
