import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { execFileSync, spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { assertVerifiedRun, isBackfill, parseVersion, releaseTag } from './release-version.mjs';

const manifest = new URL('../package.json', import.meta.url);
const pkg = JSON.parse(await readFile(manifest, 'utf8'));
const tag = process.env.RELEASE_TAG || '';
assert(tag.startsWith('v'), 'Release tag must start with v');
const version = tag.slice(1);
const { prerelease } = parseVersion(version);
assert.equal(pkg.name, 'vba-interpreter');
assert(!pkg.private, 'Package must be public');
for (const spec of Object.values(pkg.dependencies || {}))
	assert(!/^(?:file|link|workspace):/.test(spec), 'Local dependency leaked into release');

const git = (args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const sha = git(['rev-parse', 'HEAD']);
assert.equal(
	git(['rev-parse', 'refs/tags/' + tag + '^{commit}']),
	sha,
	'Checkout must match the release tag',
);
if (process.env.GITHUB_ACTIONS === 'true') {
	assert.equal(process.env.GITHUB_REF, 'refs/tags/' + tag, 'Workflow must run on the release tag');
	assert.equal(process.env.GITHUB_SHA, sha, 'Provenance must name the exact release commit');
}

if (process.argv.includes('--prepare')) {
	const runId = process.env.RELEASE_CI_RUN_ID;
	if (runId) {
		assert(/^[1-9]\d*$/.test(runId), 'Invalid CI run ID');
		assert.equal(tag, releaseTag(), 'Tag must match the deterministic version for this commit');
		const repository = process.env.GITHUB_REPOSITORY;
		for (let attempt = 0; ; attempt++) {
			const response = await fetch(
				'https://api.github.com/repos/' + repository + '/actions/runs/' + runId,
				{
					headers: {
						authorization: 'Bearer ' + process.env.GH_TOKEN,
						accept: 'application/vnd.github+json',
					},
					signal: AbortSignal.timeout(15_000),
				},
			);
			assert(response.ok, 'Could not verify the triggering CI run: ' + response.status);
			const run = await response.json();
			assertVerifiedRun(run, repository, sha);
			if (run.status === 'completed') {
				assert.equal(
					run.conclusion,
					'success',
					'CI must complete successfully before npm publishing',
				);
				break;
			}
			assert(attempt < 23, 'Timed out waiting for the triggering CI run to complete');
			await sleep(5_000);
		}
		pkg.version = version;
		await writeFile(manifest, JSON.stringify(pkg, null, '\t') + '\n');
	} else {
		assert.equal(pkg.version, version, 'Manual release tag must match package.json');
	}
	console.log('Prepared ' + pkg.name + '@' + version + ' from ' + sha);
	process.exit(0);
}

assert.equal(pkg.version, version, 'RELEASE_TAG must exactly match the prepared package version');
if (process.argv.includes('--check')) {
	console.log('Validated ' + pkg.name + '@' + version + ' from ' + tag);
	process.exit(0);
}

const registry = 'https://registry.npmjs.org/' + encodeURIComponent(pkg.name);
const lookup = (path) =>
	fetch(registry + '/' + path, {
		headers: { 'cache-control': 'no-cache' },
		signal: AbortSignal.timeout(30_000),
	});
const latest = await lookup('latest');
assert(latest.ok || latest.status === 404, 'Could not check npm latest: ' + latest.status);
const backfill = isBackfill(version, latest.ok ? (await latest.json()).version : undefined);
if (process.env.GITHUB_OUTPUT)
	await appendFile(process.env.GITHUB_OUTPUT, 'latest=' + (!backfill && !prerelease) + '\n');

const response = await lookup(version);
if (response.ok) {
	const published = await response.json();
	assert.equal(published.gitHead, sha, 'Published version belongs to a different source commit');
	console.log(pkg.name + '@' + version + ' already published from this commit.');
	process.exit(0);
}
assert.equal(response.status, 404, 'Registry lookup failed; refusing to guess publication state');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npmOptions = { stdio: 'inherit', shell: process.platform === 'win32' };
const staging = process.env.NPM_RELEASE_STAGING;
if (staging) {
	const candidate = spawnSync(
		npm,
		['pack', '.', '--ignore-scripts', '--pack-destination', staging],
		npmOptions,
	);
	assert.equal(candidate.status, 0, 'Could not pack a local release candidate');
}
const args = ['publish', '--ignore-scripts', '--access', 'public', '--provenance'];
if (prerelease) args.push('--tag', 'next');
else if (backfill) args.push('--tag', 'backfill');
const publish = spawnSync(npm, args, npmOptions);
process.exit(publish.status ?? 1);
