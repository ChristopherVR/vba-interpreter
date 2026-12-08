import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// The source anchor is the commit tagged v0.2.2, which predates automatic patch releases.
export const BASE_COMMIT = 'd7b91e9d931771fde67a954f55a17268a0e85201';
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

export function releaseTag(cwd, baseCommit = BASE_COMMIT) {
	const history = git(['rev-list', '--first-parent', 'HEAD'], cwd).split('\n');
	const distance = history.indexOf(baseCommit);
	assert(distance > 0, 'HEAD must descend from the release anchor on main');
	return 'v0.2.' + (2 + distance);
}

export function parseVersion(version) {
	const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version);
	assert(match, 'Invalid package version ' + version);
	const numbers = match.slice(1, 4).map(Number);
	assert(numbers.every(Number.isSafeInteger), 'Version component is too large');
	return { numbers, prerelease: match[4] };
}

export function isBackfill(version, latest) {
	const current = parseVersion(version);
	if (!latest || current.prerelease) return false;
	const previous = parseVersion(latest);
	for (const [i, value] of current.numbers.entries()) {
		if (value !== previous.numbers[i]) return value < previous.numbers[i];
	}
	return false;
}

export function assertVerifiedRun(run, repository, sha) {
	assert.equal(run.event, 'push', 'Release requires a push CI run');
	assert.equal(run.path, '.github/workflows/ci.yml', 'Release requires the CI workflow');
	assert.equal(run.head_branch, 'main', 'Release requires CI on main');
	assert.equal(run.head_repository?.full_name, repository, 'CI must belong to this repository');
	assert.equal(run.head_sha, sha, 'CI must verify the exact release SHA');
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) console.log(releaseTag());
