
import assert from 'node:assert/strict';
import { dlopen, FFIType, ptr } from 'bun:ffi';
import { release } from 'node:os';
import { isHVFSupported } from './is-hvf-supported';

interface SysctlResult {
    returnCode: number;
    bytesWritten: number;
    value: number | null;
}

interface TestResult {
    name: string;
    passed: boolean;
    error?: string;
}

const results: TestResult[] = [];

function readSysctlInt32(name: string): SysctlResult {
    const library = dlopen('/usr/lib/libSystem.B.dylib', {
        sysctlbyname: {
            args: [
                FFIType.ptr,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.ptr,
                FFIType.u64
            ],
            returns: FFIType.i32
        }
    });
    
    try {
        const key = Buffer.from(`${name}\0`);
        const value = new Int32Array(1);
        const size = new BigUint64Array([4n]);
        
        const returnCode = library.symbols.sysctlbyname(
          ptr(key),
          ptr(value),
          ptr(size),
          null,
          0n
        );
        
        return {
            returnCode,
            bytesWritten: Number(size[0]),
        // @ts-ignore
            value: returnCode === 0 && size[0] === 4n
              ? value[0]
              : null
        };
    } finally {
        library.close();
    }
}

function test(name: string, callback: () => void): void {
    console.log(`\n--- ${name} ---`);
    
    try {
        callback();
        
        results.push({ name, passed: true });
        console.log('PASS');
    } catch (error) {
        const message = String(error);
        
        results.push({
            name,
            passed: false,
            error: message
        });
        
        console.error('FAIL:', message);
    }
}

function testSysctl(
  name: string,
  required = false
): number | null {
    const command = Bun.spawnSync([
        '/usr/sbin/sysctl',
        '-n',
        name
    ]);
    
    const stdout = command.stdout.toString().trim();
    const stderr = command.stderr.toString().trim();
    
    console.log('Command:', {
        name,
        exitCode: command.exitCode,
        stdout,
        stderr
    });
    
    const native = readSysctlInt32(name);
    
    console.log('FFI:', native);
    
    if (command.exitCode === 0) {
        assert.match(stdout, /^-?\d+$/);
        
        assert.equal(native.returnCode, 0);
        assert.equal(native.bytesWritten, 4);
        assert.equal(native.value, Number(stdout));
        
        return native.value;
    }
    
    assert.equal(native.returnCode, -1);
    assert.equal(native.value, null);
    
    if (required) {
        throw new Error(`Required sysctl unavailable: ${name}`);
    }
    
    console.log('Property unavailable in this environment.');
    
    return null;
}

// Host information
console.log('=== System information ===');

console.log({
    platform: process.platform,
    architecture: process.arch,
    kernelVersion: release(),
    bunVersion: Bun.version
});

// 1. Confirm that libSystem and sysctlbyname
// can actually be loaded and called.
test('Native FFI availability', () => {
    const value = testSysctl('hw.ncpu', true);
    
    assert.ok(typeof value === 'number' && value > 0);
});

// 2. Additional CPU information.
test('Logical CPU count', () => {
    testSysctl('hw.logicalcpu');
});

test('Physical CPU count', () => {
    testSysctl('hw.physicalcpu');
});

// 3. Detect Apple Silicon independently of process.arch.
test('Apple Silicon detection', () => {
    const value = testSysctl('hw.optional.arm64');
    
    assert.ok(value === null || value === 0 || value === 1);
});

// 4. Check whether this process runs through Rosetta.
test('Rosetta translation detection', () => {
    const result = readSysctlInt32('sysctl.proc_translated');
    
    console.log(result);
    
    if (result.returnCode === 0) {
        assert.equal(result.bytesWritten, 4);
        assert.ok(result.value === 0 || result.value === 1);
    } else {
        assert.equal(result.returnCode, -1);
        assert.equal(result.value, null);
    }
});

// 5. Query the Hypervisor Framework capability.
test('Hypervisor Framework capability', () => {
    const value = testSysctl('kern.hv_support');
    
    assert.ok(value === null || value === 0 || value === 1);
});

// 6. Test the original implementation.
test('isHVFSupported() implementation', () => {
    const expected = testSysctl('kern.hv_support');
    const actual = isHVFSupported();
    
    console.log({
        expected,
        actual
    });
    
    assert.equal(
      actual,
      expected === null ? null : expected === 1
    );
});

// 7. Deliberately query a nonexistent property.
test('Nonexistent sysctl error handling', () => {
    const value = testSysctl(
      'kern.grubtheme_nonexistent_test_property'
    );
    
    assert.equal(value, null);
});

// Final report
console.log('\n=== Test summary ===');

console.table(results);

const passed = results.filter(result => result.passed).length;
const failed = results.length - passed;

console.log({
    total: results.length,
    passed,
    failed
});

process.exitCode = failed > 0 ? 1 : 0;
