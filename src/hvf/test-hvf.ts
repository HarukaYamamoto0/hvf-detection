import assert from 'node:assert/strict';
import {isHVFSupported} from './is-hvf-supported';

const result = Bun.spawnSync([
	'/usr/sbin/sysctl',
	'-n',
	'kern.hv_support'
]);

assert.equal(result.exitCode, 0);

const expected = result.stdout.toString().trim();
const actual = isHVFSupported();

console.log({
	platform: process.platform,
	architecture: process.arch,
	bunVersion: Bun.version,
	sysctl: expected,
	ffi: actual
});

assert.match(expected, /^[01]$/);
assert.equal(actual, expected === '1');

console.log('HVF detection test passed.');