const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function memoryStorage() {
    const data = new Map();
    return {
        getItem(key) {
            return data.has(key) ? data.get(key) : null;
        },
        setItem(key, value) {
            data.set(key, String(value));
        }
    };
}

describe('recent events', () => {
    let recent;

    beforeEach(() => {
        global.localStorage = memoryStorage();
        delete require.cache[require.resolve('../../client/js/recent.js')];
        recent = require('../../client/js/recent.js');
    });

    it('remembers the newest event first and drops expired links', () => {
        recent.remember({ id: 'aaaa1111', name: 'Miami Trip', createdAt: 1, expiresAt: Date.now() + 60_000 });
        recent.remember({ id: 'bbbb2222', name: 'Dinner', createdAt: 2, expiresAt: Date.now() + 60_000 });
        recent.remember({ id: 'cccc3333', name: 'Old', createdAt: 3, expiresAt: 1 });
        assert.deepEqual(recent.list().map(item => item.id), ['bbbb2222', 'aaaa1111']);
    });

    it('forgets a missing event and builds a share path', () => {
        recent.remember({ id: 'aaaa1111', name: 'Miami Trip', expiresAt: Date.now() + 60_000 });
        recent.remember({ id: 'bbbb2222', name: 'Dinner', expiresAt: Date.now() + 60_000 });
        recent.forget('aaaa1111');
        recent.drop(['bbbb2222', 'missing1']);
        assert.deepEqual(recent.list(), []);
        recent.remember({ id: 'cccc3333', name: 'Cabin', createdAt: 3, expiresAt: Date.now() + 60_000 });
        recent.refresh({ id: 'cccc3333', name: 'Cabin weekend', createdAt: 3, expiresAt: Date.now() + 120_000 });
        recent.refresh({});
        assert.equal(recent.list()[0].name, 'Cabin weekend');
        assert.equal(recent.href('ab/c'), '/?s=ab%2Fc');
        assert.equal(recent.expiryLabel({}), 'Expires in 3 months');
        assert.match(recent.expiryLabel({ expiresAt: Date.UTC(2026, 0, 2) }), /Expires /);
    });

    it('ignores broken stored values', () => {
        localStorage.setItem('splitexp-recent', '{');
        assert.deepEqual(recent.list(), []);
        localStorage.setItem('splitexp-recent', JSON.stringify([{ id: 'ok' }, { name: 'No id' }, null]));
        assert.deepEqual(recent.list(), []);
    });
});
