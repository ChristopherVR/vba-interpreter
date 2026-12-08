import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { assertVerifiedRun, isBackfill, releaseTag } from './release-version.mjs';

test('patch tags are stable per exact commit and ordered along main', () => {
	const cwd = mkdtempSync(join(tmpdir(), 'vba-release-version-'));
	const git = (...args) =>
		execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
	const commit = (title) =>
		git(
			'-c',
			'user.name=Test',
			'-c',
			'user.email=test@example.com',
			'commit',
			'--allow-empty',
			'-m',
			title,
		);
	try {
		git('init', '-b', 'main');
		commit('anchor');
		const anchor = git('rev-parse', 'HEAD');
		assert.throws(() => releaseTag(cwd, anchor));
		commit('first');
		const first = git('rev-parse', 'HEAD');
		assert.equal(releaseTag(cwd, anchor), 'v0.2.3');
		commit('second');
		assert.equal(releaseTag(cwd, anchor), 'v0.2.4');
		assert.throws(() => releaseTag(cwd, 'missing'));
		git('checkout', '--detach', first);
		assert.equal(releaseTag(cwd, anchor), 'v0.2.3');
	} finally {
		rmSync(cwd, { recursive: true, force: true });
	}
});

test('exact push CI checks reject wrong workflow, source, branch or repository', () => {
	const repository = 'ChristopherVR/vba-interpreter';
	const sha = 'a'.repeat(40);
	const run = {
		event: 'push',
		path: '.github/workflows/ci.yml',
		head_branch: 'main',
		head_sha: sha,
		head_repository: { full_name: repository },
	};
	assert.doesNotThrow(() => assertVerifiedRun(run, repository, sha));
	for (const override of [
		{ event: 'pull_request' },
		{ path: 'elsewhere' },
		{ head_branch: 'topic' },
		{ head_sha: 'b'.repeat(40) },
		{ head_repository: { full_name: 'fork/vba-interpreter' } },
	]) {
		assert.throws(() => assertVerifiedRun({ ...run, ...override }, repository, sha));
	}
});

test('late publishing cannot move latest backward', () => {
	assert.equal(isBackfill('0.2.9', '0.2.11'), true);
	assert.equal(isBackfill('0.2.11', '0.2.9'), false);
	assert.equal(isBackfill('0.3.0', '0.2.99'), false);
	assert.equal(isBackfill('0.2.11', '0.2.11'), false);
	assert.equal(isBackfill('0.2.9-rc.1', '0.2.11'), false);
	assert.equal(isBackfill('0.2.9', undefined), false);
});
