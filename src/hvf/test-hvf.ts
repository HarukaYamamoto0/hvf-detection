import assert from 'node:assert/strict';
import { isHVFSupported } from './is-hvf-supported';

const result = Bun.spawnSync([
    '/usr/sbin/sysctl',
    '-n',
    'kern.hv_support'
]);

const actual = isHVFSupported();
const expected = result.stdout.toString().trim();

console.log({
    platform: process.platform,
    architecture: process.arch,
    bunVersion: Bun.version,
    exitCode: result.exitCode,
    stdout: expected,
    stderr: result.stderr.toString().trim(),
    ffi: actual
});

if (result.exitCode === 0) {
    assert.match(expected, /^[01]$/);
    assert.equal(actual, expected === '1');
} else {
    assert.equal(actual, null);
    console.log('HVF capability could not be queried.');
}

console.log('HVF detection test passed.');
