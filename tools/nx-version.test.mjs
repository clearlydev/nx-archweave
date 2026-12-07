import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareNxVersions, isNxVersion } from './nx-version.mjs';

test('an exact version, with or without a prerelease part, is an Nx version', () => {
  for (const version of ['24.1.1', '23.3.3', '24.2.0-beta.2', '24.2.0-rc.0', '24.2.0-canary.20261204-2074541']) {
    assert.equal(isNxVersion(version), true, version);
  }
});

test('a tag, a range, a partial version or anything around it is not', () => {
  for (const version of ['latest', 'next', '24', '24.1', 'v24.1.0', '^24.1.0', '24.1.0 ', ' 24.1.0', '24.1.0+build.1', '24.1.0-', '24.1.0\n']) {
    assert.equal(isNxVersion(version), false, JSON.stringify(version));
  }
});

test('versions compare by semver precedence, prereleases below their release', () => {
  assert.equal(compareNxVersions('24.1.1', '24.1.0'), 1);
  assert.equal(compareNxVersions('24.1.0', '24.1.1'), -1);
  assert.equal(compareNxVersions('24.1.1', '24.1.1'), 0);
  assert.equal(compareNxVersions('24.2.0-beta.2', '24.1.1'), 1);
  assert.equal(compareNxVersions('24.2.0', '24.2.0-beta.2'), 1);
  assert.equal(compareNxVersions('24.2.0-beta.10', '24.2.0-beta.2'), 1);
  assert.equal(compareNxVersions('24.2.0-beta.2', '24.2.0-rc.0'), -1);
  assert.equal(compareNxVersions('24.2.0-beta', '24.2.0-beta.1'), -1);
  assert.equal(compareNxVersions('25.0.0', '24.99.99'), 1);
});

test('comparing something that is not an Nx version throws', () => {
  assert.throws(() => compareNxVersions('latest', '24.1.0'), /not an exact Nx version: "latest"/);
});
