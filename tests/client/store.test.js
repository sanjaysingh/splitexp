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

describe('client store', () => {
    let store;
    let fetchCalls;

    beforeEach(() => {
        global.localStorage = memoryStorage();
        require('../../shared/limits.js');
        require('../../shared/validation.js');
        delete require.cache[require.resolve('../../client/js/recent.js')];
        global.recentExpenses = require('../../client/js/recent.js');
        global.window = {
            location: {
                href: 'http://localhost:8787/',
                search: ''
            }
        };
        global.history = {
            replaceState(_state, _title, url) {
                const next = new URL(url, 'http://localhost:8787/');
                window.location.href = next.toString();
                window.location.search = next.search;
            }
        };
        fetchCalls = [];
        global.fetch = async (url, options = {}) => {
            fetchCalls.push({ url, options });
            if (url === '/api/splits') {
                return {
                    ok: true,
                    status: 201,
                    json: async () => ({
                        id: 'abcd1234',
                        name: 'Miami Trip',
                        people: [],
                        expenses: [],
                        createdAt: 10,
                        expiresAt: Date.now() + 60_000
                    })
                };
            }
            if (url.includes('/api/splits/abcd1234') && (!options.method || options.method === 'GET')) {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        id: 'abcd1234',
                        name: 'Miami Trip',
                        people: ['Ada'],
                        expenses: [],
                        createdAt: 10,
                        expiresAt: Date.now() + 60_000
                    })
                };
            }
            if (options.method === 'PUT') {
                return { ok: true, status: 200, json: async () => ({}) };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };
        delete require.cache[require.resolve('../../client/js/store.js')];
        store = require('../../client/js/store.js');
        store.resetToCreate();
    });

    it('adds and removes people while keeping expense cleanup in sync', async () => {
        assert.equal(store.addPerson('Ada'), '');
        assert.equal(store.addPerson('Ben'), '');
        store.state.expenses.push({
            id: 1,
            payer: 'Ada',
            amount: 10,
            description: 'Taxi',
            sharers: ['Ada', 'Ben']
        });
        store.removePerson(0);
        assert.deepEqual(store.state.people, ['Ben']);
        assert.deepEqual(store.state.expenses, []);
        assert.equal(fetchCalls.some(call => call.options.method === 'PUT'), false);
    });

    it('creates, loads, and saves an event through the API', async () => {
        const created = await store.createSplit('Miami Trip');
        store.applySplit(created);
        assert.equal(store.state.name, 'Miami Trip');
        assert.match(store.shareUrl(), /s=abcd1234/);
        assert.match(store.shareUrl(), /tab=people/);
        assert.equal(recentExpenses.list()[0].id, 'abcd1234');

        store.resetToCreate();
        window.location.search = '?s=abcd1234';
        window.location.href = 'http://localhost:8787/?s=abcd1234';
        await store.loadState();
        assert.deepEqual(store.state.people, ['Ada']);
        assert.equal(store.state.loading, false);

        assert.equal(store.addExpense({
            id: 1,
            payer: 'Ada',
            amount: 8,
            description: 'Coffee',
            sharers: ['Ada']
        }), '');
        await store.saveState();
        assert.equal(fetchCalls.at(-1).options.method, 'PUT');
    });

    it('keeps the selected tab in the share URL and restores it on load', async () => {
        store.applySplit({
            id: 'abcd1234',
            name: 'Miami Trip',
            people: ['Ada'],
            expenses: [],
            createdAt: 10,
            expiresAt: Date.now() + 60_000
        });
        store.setCurrentTab('Settlements');
        assert.equal(store.getCurrentTab(), 'Settlements');
        assert.match(window.location.search, /tab=settlements/);
        assert.match(store.shareUrl(), /tab=settlements/);

        store.resetToCreate();
        assert.equal(window.location.search.includes('tab='), false);
        window.location.search = '?s=abcd1234&tab=expenses';
        window.location.href = 'http://localhost:8787/?s=abcd1234&tab=expenses';
        await store.loadState();
        assert.equal(store.getCurrentTab(), 'Expenses');

        store.resetToCreate();
        window.location.search = '?s=abcd1234&tab=unknown';
        window.location.href = 'http://localhost:8787/?s=abcd1234&tab=unknown';
        await store.loadState();
        assert.equal(store.getCurrentTab(), 'People');
        assert.match(window.location.search, /tab=people/);
    });

    it('refuses an expense that would exceed the data limit', () => {
        store.state.id = 'abcd1234';
        store.state.people = Array.from({ length: 15 }, (_, index) => `Person${String(index).padStart(2, '0')}Name`);
        store.state.expenses = Array.from({ length: 20 }, (_, index) => ({
            id: index + 1,
            payer: store.state.people[0],
            amount: 10,
            description: `Expense description ${index}`.slice(0, 50),
            sharers: store.state.people
        }));
        const error = store.addExpense({
            id: 99,
            payer: store.state.people[0],
            amount: 10,
            description: 'One more dinner',
            sharers: store.state.people
        });
        assert.equal(error, 'This event is at the 2KB data limit.');
    });

    it('clears the event when the link has expired', async () => {
        recentExpenses.remember({ id: 'expired1', name: 'Old trip', expiresAt: Date.now() + 60_000 });
        window.location.search = '?s=expired1';
        window.location.href = 'http://localhost:8787/?s=expired1';
        global.fetch = async () => ({ ok: false, status: 410, json: async () => ({}) });
        await store.loadState();
        assert.equal(store.state.id, null);
        assert.equal(store.state.notice, 'This event has expired.');
        assert.deepEqual(recentExpenses.list(), []);
    });

    it('drops recent events the server no longer has', async () => {
        recentExpenses.remember({ id: 'live1234', name: 'Live', expiresAt: Date.now() + 60_000 });
        recentExpenses.remember({ id: 'gone1234', name: 'Gone', expiresAt: Date.now() + 60_000 });
        recentExpenses.remember({ id: 'old12345', name: 'Expired', expiresAt: Date.now() + 60_000 });
        global.fetch = async (url) => {
            if (String(url).includes('live1234')) {
                return { ok: true, status: 200, json: async () => ({ id: 'live1234', name: 'Live', expiresAt: Date.now() + 120_000 }) };
            }
            if (String(url).includes('old12345')) {
                return { ok: false, status: 410, json: async () => ({}) };
            }
            return { ok: false, status: 404, json: async () => ({}) };
        };
        await store.discardMissingRecent();
        assert.deepEqual(recentExpenses.list().map(item => item.id), ['live1234']);
    });

    it('keeps a recent event when the server check fails', async () => {
        recentExpenses.remember({ id: 'live1234', name: 'Live', expiresAt: Date.now() + 60_000 });
        global.fetch = async () => {
            throw new Error('offline');
        };
        await store.discardMissingRecent();
        assert.deepEqual(recentExpenses.list().map(item => item.id), ['live1234']);
    });

    it('exports the open event and imports a replacement', async () => {
        store.applySplit({
            id: 'abcd1234',
            name: 'Miami Trip',
            people: ['Ada'],
            expenses: [],
            createdAt: 10,
            expiresAt: Date.now() + 60_000
        });
        assert.deepEqual(store.exportData(), {
            name: 'Miami Trip',
            people: ['Ada'],
            expenses: []
        });
        assert.equal(store.exportFileName(), 'miami-trip.json');
        assert.deepEqual(JSON.parse(store.exportJsonText()), {
            name: 'Miami Trip',
            people: ['Ada'],
            expenses: []
        });

        const error = await store.importData({
            name: 'Other name',
            people: ['Ben', 'Cara'],
            expenses: [{
                id: 1,
                payer: 'Ben',
                amount: 12,
                description: 'Lunch',
                sharers: ['Ben', 'Cara']
            }]
        });
        assert.equal(error, '');
        assert.equal(store.state.name, 'Miami Trip');
        assert.deepEqual(store.state.people, ['Ben', 'Cara']);
        assert.equal(store.state.expenses[0].description, 'Lunch');
        assert.equal(fetchCalls.at(-1).options.method, 'PUT');
    });

    it('rejects an invalid import and keeps the current event', async () => {
        store.applySplit({
            id: 'abcd1234',
            name: 'Miami Trip',
            people: ['Ada'],
            expenses: [],
            createdAt: 10,
            expiresAt: Date.now() + 60_000
        });
        assert.equal(await store.importData({ people: ['Ada'] }), 'That file is not a valid event.');
        assert.deepEqual(store.state.people, ['Ada']);
        assert.equal(store.exportFileName.call({ state: { name: '***' } }), 'event.json');
    });

    it('forgets the open event when a save finds it gone', async () => {
        store.applySplit({
            id: 'gone1234',
            name: 'Gone',
            people: ['Ada'],
            expenses: [],
            createdAt: 10,
            expiresAt: Date.now() + 60_000
        });
        global.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
        await store.saveState();
        assert.equal(store.state.id, null);
        assert.equal(store.state.notice, 'That event could not be found.');
        assert.deepEqual(recentExpenses.list(), []);
    });
});
