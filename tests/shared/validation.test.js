const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { utf8Bytes, validateName, validateSplit } = require('../../shared/validation.js');

describe('validation', () => {
    it('accepts a trimmed event name within the limit', () => {
        assert.equal(validateName('  Miami Trip  '), 'Miami Trip');
    });

    it('rejects missing, blank, oversized, and non-text names', () => {
        assert.equal(validateName(null), null);
        assert.equal(validateName('   '), null);
        assert.equal(validateName('x'.repeat(51)), null);
        assert.equal(validateName(12), null);
    });

    it('normalizes a valid split payload', () => {
        const result = validateSplit({
            people: [' Ada ', 'Ben'],
            expenses: [{
                id: 4,
                payer: 'Ada',
                amount: 12.5,
                description: '  Dinner  ',
                sharers: ['Ada', 'Ben']
            }]
        });
        assert.deepEqual(result.people, ['Ada', 'Ben']);
        assert.deepEqual(result.expenses, [{
            id: 4,
            payer: 'Ada',
            amount: 12.5,
            description: 'Dinner',
            sharers: ['Ada', 'Ben']
        }]);
        assert.equal(result.tooLarge, undefined);
    });

    it('assigns an id when an expense id is missing', () => {
        const result = validateSplit({
            people: ['Ada'],
            expenses: [{
                payer: 'Ada',
                amount: 3,
                description: 'Tea',
                sharers: ['Ada']
            }]
        });
        assert.equal(result.expenses[0].id, 1);
    });

    it('rejects malformed split payloads', () => {
        assert.equal(validateSplit(null), null);
        assert.equal(validateSplit([]), null);
        assert.equal(validateSplit({ people: 'Ada', expenses: [] }), null);
        assert.equal(validateSplit({ people: Array.from({ length: 16 }, (_, i) => `P${i}`), expenses: [] }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: Array.from({ length: 31 }, (_, i) => ({
                payer: 'Ada',
                amount: 1,
                description: `Item ${i}`,
                sharers: ['Ada']
            }))
        }), null);
        assert.equal(validateSplit({ people: [12], expenses: [] }), null);
        assert.equal(validateSplit({ people: ['Ada', 'Ada'], expenses: [] }), null);
        assert.equal(validateSplit({ people: ['Ada'], expenses: [null] }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ben', amount: 1, description: 'Tea', sharers: ['Ada'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 0, description: 'Tea', sharers: ['Ada'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: Number.POSITIVE_INFINITY, description: 'Tea', sharers: ['Ada'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 1, description: 4, sharers: ['Ada'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 1, description: '   ', sharers: ['Ada'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 1, description: 'x'.repeat(51), sharers: ['Ada'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 1, description: 'Tea', sharers: [] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 1, description: 'Tea', sharers: ['Ben'] }]
        }), null);
        assert.equal(validateSplit({
            people: ['Ada'],
            expenses: [{ payer: 'Ada', amount: 1, description: 'Tea', sharers: ['Ada', 'Ada'] }]
        }), null);
    });

    it('flags a payload that exceeds the 2KB limit', () => {
        const people = Array.from({ length: 15 }, (_, index) => `Person${String(index).padStart(2, '0')}Name`);
        const expenses = Array.from({ length: 30 }, (_, index) => ({
            payer: people[0],
            amount: 10,
            description: `Expense description ${index}`.slice(0, 50),
            sharers: people
        }));
        assert.ok(utf8Bytes(JSON.stringify({ people, expenses })) > 2048);
        assert.deepEqual(validateSplit({ people, expenses }), { tooLarge: true });
    });

    it('exposes validation to the browser after limits are loaded', () => {
        const limits = fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'limits.js'), 'utf8');
        const validation = fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'validation.js'), 'utf8');
        const context = {};
        context.globalThis = context;
        vm.runInNewContext(`${limits}\n${validation}`, context);
        assert.equal(context.SplitValidation.validateName(' Sean Farewell '), 'Sean Farewell');
        assert.equal(typeof context.SplitValidation.utf8Bytes, 'function');
    });
});
