import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { analyzeCommits } from '@semantic-release/commit-analyzer';
import { generateNotes } from '@semantic-release/release-notes-generator';
import changelog from '@semantic-release/changelog';
import semver from 'semver';
import config from '../release.config.js';
import versions from './update-release-version.js';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const sourceSha = process.env.SOURCE_SHA;
assert.equal(git('rev-parse', '--is-shallow-repository').trim(), 'false');
for (const ref of ['HEAD', 'refs/remotes/origin/main']) assert.equal(git('rev-parse', ref).trim(), sourceSha);
assert.equal(git('status', '--porcelain'), '', 'Expected a clean source checkout');

const paths = ['CHANGELOG.md', 'gradle.properties', 'src/main/java/com/amplitude/Constants.java'];
for (const path of paths) {
  assert.equal(realpathSync(path), resolve(path), 'Symlink in release path');
  const file = statSync(path);
  assert(file.isFile() && file.nlink === 1, 'Expected regular release files');
}
const tag = git('tag', '--merged', 'HEAD', '--list', 'v*').split('\n')
  .filter(t => /^v\d+\.\d+\.\d+$/.test(t) && semver.valid(t)).sort(semver.rcompare)[0];
assert(tag, 'Missing stable Java release tag');
const previous = tag.slice(1);
assert.deepEqual(readFileSync(paths[1], 'utf8').match(/^[ \t]*VERSION_NAME\b.*$/gm), ['VERSION_NAME=' + previous]);
const constants = readFileSync(paths[2], 'utf8').match(/^.*\bSDK_VERSION\s*=.*$/gm);
assert.deepEqual(constants?.map(line => line.trim()), [`String SDK_VERSION = "${previous}";`]);

// Read plugin settings and dependencies from the reviewed tooling checkout.
// The semantic-release CLI checks push access even on a dry run.
const plugins = Object.fromEntries(config.plugins);
const context = { cwd: resolve(import.meta.dirname, '..'), logger: { log() {} },
  options: { repositoryUrl: 'https://github.com/amplitude/Amplitude-Java' },
  lastRelease: { version: previous, gitTag: tag } };
const log = git('log', '--no-show-signature', '-z', '--format=%H%x00%B', `refs/tags/${tag}..HEAD`, '--');
const commits = Array.from(log.matchAll(/([0-9a-f]{40})\0([^\0]*)\0/g), ([, hash, message]) => ({ hash, message: message.trim() }));
const type = await analyzeCommits(plugins['@semantic-release/commit-analyzer'], {
  ...context, commits: commits.filter(c => !/\[skip\s+release\]|\[release\s+skip\]/i.test(c.message)),
});

const version = type ? semver.inc(previous, type) : '';
if (type) {
  assert(version && !git('tag', '--list', 'v' + version).trim(), 'Invalid or existing version');
  const nextRelease = { version, gitTag: 'v' + version, gitHead: sourceSha };
  const notes = (await generateNotes(plugins['@semantic-release/release-notes-generator'],
    { ...context, commits, nextRelease })).trim();
  assert(notes, 'Missing release notes');
  const source = { cwd: process.cwd(), nextRelease: { ...nextRelease, notes }, logger: console };
  await versions.prepare({}, source);
  await changelog.prepare(plugins['@semantic-release/changelog'], source);
  const files = Object.fromEntries(paths.map(path => [path, readFileSync(path, 'base64')]));
  writeFileSync('../candidate.json', JSON.stringify({ sourceSha, previousVersion: previous, version, notes, files }), { flag: 'wx' });
}
appendFileSync(process.env.GITHUB_OUTPUT, `version=${version}\n`);
