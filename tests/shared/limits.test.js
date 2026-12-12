const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const limits = require('../../shared/limits.js');

describe('limits', () => {
    it('keeps the event caps used by the client and server', () => {
        assert.equal(limits.MAX_PEOPLE, 15);
        assert.equal(limits.MAX_EXPENSES, 30);
        assert.equal(limits.MAX_NAME_LENGTH, 50);
        assert.equal(limits.MAX_DESCRIPTION_LENGTH, 50);
        assert.equal(limits.MAX_DATA_BYTES, 2048);
        assert.equal(limits.TTL_MS, 30 * 24 * 60 * 60 * 1000);
    });

    it('exposes the same limits to the browser', () => {
        const source = fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'limits.js'), 'utf8');
        const context = {};
        context.globalThis = context;
        vm.runInNewContext(source, context);
        assert.equal(context.SplitLimits.MAX_PEOPLE, 15);
        assert.equal(context.SplitLimits.MAX_DATA_BYTES, 2048);
    });
});
