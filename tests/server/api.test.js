const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function createDb(rows = new Map()) {
    return {
        rows,
        prepare(sql) {
            return {
                bind(...args) {
                    return {
                        async first() {
                            if (/SELECT id/.test(sql)) {
                                return rows.get(args[0]) || null;
                            }
                            return null;
                        },
                        async run() {
                            if (/^INSERT/.test(sql)) {
                                const [id, name, people, expenses, createdAt, expiresAt] = args;
                                if (rows.has(id)) {
                                    throw new Error('UNIQUE constraint failed: splits.id');
                                }
                                rows.set(id, {
                                    id,
                                    name,
                                    people,
                                    expenses,
                                    created_at: createdAt,
                                    expires_at: expiresAt
                                });
                                return { meta: { changes: 1 } };
                            }
                            if (/^UPDATE/.test(sql)) {
                                const [people, expenses, _updatedAt, id] = args;
                                const row = rows.get(id);
                                if (row) {
                                    row.people = people;
                                    row.expenses = expenses;
                                }
                                return { meta: { changes: row ? 1 : 0 } };
                            }
                            if (/DELETE FROM splits WHERE id/.test(sql)) {
                                return { meta: { changes: rows.delete(args[0]) ? 1 : 0 } };
                            }
                            if (/DELETE FROM splits WHERE expires_at/.test(sql)) {
                                let changes = 0;
                                for (const [id, row] of rows) {
                                    if (row.expires_at > 0 && row.expires_at <= args[0]) {
                                        rows.delete(id);
                                        changes += 1;
                                    }
                                }
                                return { meta: { changes } };
                            }
                            throw new Error(`Unhandled SQL: ${sql}`);
                        }
                    };
                }
            };
        }
    };
}

async function request(worker, method, path, body, env, extraHeaders = {}) {
    const init = {
        method,
        headers: {
            origin: 'https://splitexp.test',
            'sec-fetch-site': 'same-origin',
            ...extraHeaders
        }
    };
    if (body !== undefined) {
        if (!Object.prototype.hasOwnProperty.call(extraHeaders, 'content-type')) {
            init.headers['content-type'] = 'application/json';
        }
        init.body = typeof body === 'string' ? body : JSON.stringify(body);
        init.headers['content-length'] = String(Buffer.byteLength(init.body));
    }
    return worker.fetch(new Request(`https://splitexp.test${path}`, init), env);
}

describe('split API', () => {
    let worker;
    let env;

    beforeEach(async () => {
        worker = (await import('../../server/index.js')).default;
        env = {
            DB: createDb(),
            ASSETS: {
                fetch() {
                    return new Response('static', { status: 200 });
                }
            }
        };
    });

    it('creates a named event and returns it by id', async () => {
        const created = await request(worker, 'POST', '/api/splits', { name: ' Miami Trip ' }, env);
        assert.equal(created.status, 201);
        const split = await created.json();
        assert.equal(split.name, 'Miami Trip');
        assert.match(split.id, /^[A-Za-z0-9]{8}$/);

        const loaded = await request(worker, 'GET', `/api/splits/${split.id}`, undefined, env);
        assert.equal(loaded.status, 200);
        assert.equal((await loaded.json()).name, 'Miami Trip');
    });

    it('rejects a missing event name', async () => {
        const response = await request(worker, 'POST', '/api/splits', { name: '  ' }, env);
        assert.equal(response.status, 400);
    });

    it('saves people and expenses for a live event', async () => {
        const created = await (await request(worker, 'POST', '/api/splits', { name: 'Dinner' }, env)).json();
        const saved = await request(worker, 'PUT', `/api/splits/${created.id}`, {
            people: ['Ada', 'Ben'],
            expenses: [{
                id: 1,
                payer: 'Ada',
                amount: 20,
                description: 'Pizza',
                sharers: ['Ada', 'Ben']
            }]
        }, env);
        assert.equal(saved.status, 200);
        const body = await saved.json();
        assert.deepEqual(body.people, ['Ada', 'Ben']);
        assert.equal(body.expenses[0].description, 'Pizza');
        assert.equal(body.name, 'Dinner');
    });

    it('returns the expected client errors', async () => {
        assert.equal((await request(worker, 'GET', '/api/splits/nope!', undefined, env)).status, 400);
        assert.equal((await request(worker, 'GET', '/api/splits/missing1', undefined, env)).status, 404);
        assert.equal((await request(worker, 'POST', '/api/other', { name: 'X' }, env)).status, 404);
        assert.equal((await request(worker, 'DELETE', '/api/splits/missing1', undefined, env)).status, 405);
        assert.equal((await request(worker, 'POST', '/api/splits', '{', env)).status, 400);

        const created = await (await request(worker, 'POST', '/api/splits', { name: 'Dinner' }, env)).json();
        const invalid = await request(worker, 'PUT', `/api/splits/${created.id}`, {
            people: ['Ada'],
            expenses: [{ payer: 'Ben', amount: 1, description: 'Tea', sharers: ['Ada'] }]
        }, env);
        assert.equal(invalid.status, 400);

        const people = Array.from({ length: 15 }, (_, index) => `Person${String(index).padStart(2, '0')}Name`);
        const expenses = Array.from({ length: 30 }, (_, index) => ({
            payer: people[0],
            amount: 10,
            description: `Expense description ${index}`.slice(0, 50),
            sharers: people
        }));
        const tooLarge = await request(worker, 'PUT', `/api/splits/${created.id}`, { people, expenses }, env);
        assert.equal(tooLarge.status, 413);
    });

    it('returns gone for an expired event', async () => {
        env.DB.rows.set('expired1', {
            id: 'expired1',
            name: 'Old',
            people: '[]',
            expenses: '[]',
            created_at: 1,
            expires_at: 2
        });
        const response = await request(worker, 'GET', '/api/splits/expired1', undefined, env);
        assert.equal(response.status, 410);
    });

    it('serves static assets for non-API paths', async () => {
        const response = await request(worker, 'GET', '/', undefined, env);
        assert.equal(response.status, 200);
        assert.equal(await response.text(), 'static');
    });

    it('rejects writes that do not come from this app', async () => {
        const missingOrigin = await worker.fetch(new Request('https://splitexp.test/api/splits', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ name: 'Dinner' })
        }), env);
        assert.equal(missingOrigin.status, 403);

        const foreignOrigin = await request(worker, 'POST', '/api/splits', { name: 'Dinner' }, env, {
            origin: 'https://other.example'
        });
        assert.equal(foreignOrigin.status, 403);

        const crossSite = await request(worker, 'POST', '/api/splits', { name: 'Dinner' }, env, {
            'sec-fetch-site': 'cross-site'
        });
        assert.equal(crossSite.status, 403);

        const wrongType = await request(worker, 'POST', '/api/splits', { name: 'Dinner' }, env, {
            'content-type': 'text/plain'
        });
        assert.equal(wrongType.status, 415);

        const foreignRead = await request(worker, 'GET', '/api/splits/missing1', undefined, env, {
            origin: 'https://other.example'
        });
        assert.equal(foreignRead.status, 403);
    });

    it('deletes expired events on the scheduled trigger', async () => {
        env.DB.rows.set('old', {
            id: 'old',
            name: 'Old',
            people: '[]',
            expenses: '[]',
            created_at: 1,
            expires_at: 2
        });
        await worker.scheduled({}, env);
        assert.equal(env.DB.rows.has('old'), false);
    });
});
