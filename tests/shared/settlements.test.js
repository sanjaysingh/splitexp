const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { calculateBalances, calculateSettlements, toCents } = require('../../shared/settlements.js');

function cents(amount) {
    return Math.round(amount * 100);
}

function netFromPayments(people, payments) {
    const net = Object.fromEntries(people.map(person => [person, 0]));
    payments.forEach(payment => {
        net[payment.from] -= cents(payment.amount);
        net[payment.to] += cents(payment.amount);
    });
    return net;
}

function expectedBalances(people, expenses) {
    const balances = Object.fromEntries(people.map(person => [person, 0]));
    expenses.forEach(expense => {
        const total = cents(expense.amount);
        const sharers = expense.sharers.filter((name, index, list) => people.includes(name) && list.indexOf(name) === index);
        if (!people.includes(expense.payer) || !sharers.length || total <= 0) {
            return;
        }
        const base = Math.floor(total / sharers.length);
        let remainder = total % sharers.length;
        sharers.forEach(person => {
            const share = base + (remainder > 0 ? 1 : 0);
            if (remainder > 0) remainder -= 1;
            balances[person] -= share;
        });
        balances[expense.payer] += total;
    });
    return balances;
}

function assertSettles(people, expenses) {
    const payments = calculateSettlements(people, expenses);
    const balances = expectedBalances(people, expenses);
    const settled = { ...balances };
    payments.forEach(payment => {
        assert.equal(Number.isInteger(cents(payment.amount)), true);
        assert.ok(payment.amount > 0, 'payments must be positive');
        assert.notEqual(payment.from, payment.to);
        assert.ok(people.includes(payment.from));
        assert.ok(people.includes(payment.to));
        settled[payment.from] += cents(payment.amount);
        settled[payment.to] -= cents(payment.amount);
    });
    people.forEach(person => {
        assert.equal(settled[person], 0, `${person} should be settled`);
    });
    const paid = payments.reduce((sum, payment) => sum + cents(payment.amount), 0);
    const owed = people.reduce((sum, person) => sum + Math.max(0, -balances[person]), 0);
    assert.equal(paid, owed);
    return payments;
}

describe('settlement money rules', () => {
    it('returns no payments when there are no people or expenses', () => {
        assert.deepEqual(calculateSettlements([], []), []);
        assert.deepEqual(calculateSettlements(['Ada'], []), []);
        assert.deepEqual(calculateSettlements([], [{ payer: 'Ada', amount: 10, sharers: ['Ada'] }]), []);
    });

    it('returns no payments when one person pays for themselves', () => {
        assert.deepEqual(assertSettles(['Ada'], [
            { payer: 'Ada', amount: 42.5, sharers: ['Ada'] }
        ]), []);
    });

    it('asks the other person to repay a fully covered expense', () => {
        const payments = assertSettles(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 20, sharers: ['Ben'] }
        ]);
        assert.deepEqual(payments, [{ from: 'Ben', to: 'Ada', amount: 20 }]);
    });

    it('splits an even bill between the payer and one other person', () => {
        const payments = assertSettles(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 42, sharers: ['Ada', 'Ben'] }
        ]);
        assert.deepEqual(payments, [{ from: 'Ben', to: 'Ada', amount: 21 }]);
    });

    it('keeps a three-way split exact to the cent', () => {
        const people = ['Ada', 'Ben', 'Cara'];
        const expenses = [{ payer: 'Ada', amount: 10, sharers: people }];
        const payments = assertSettles(people, expenses);
        const shares = expectedBalances(people, expenses);
        assert.equal(shares.Ada + shares.Ben + shares.Cara, 0);
        assert.equal(Math.abs(shares.Ben) + Math.abs(shares.Cara), shares.Ada);
        payments.forEach(payment => {
            assert.equal(payment.amount, cents(payment.amount) / 100);
        });
    });

    it('assigns leftover cents so the shares still add up to the bill', () => {
        const people = ['Ada', 'Ben', 'Cara'];
        const balances = expectedBalances(people, [
            { payer: 'Ada', amount: 10, sharers: people }
        ]);
        assert.deepEqual(balances, { Ada: 666, Ben: -333, Cara: -333 });
        assertSettles(people, [{ payer: 'Ada', amount: 10, sharers: people }]);
    });

    it('rounds a bill to the nearest cent before splitting', () => {
        const people = ['Ada', 'Ben'];
        const payments = assertSettles(people, [
            { payer: 'Ada', amount: 10.006, sharers: people }
        ]);
        assert.deepEqual(payments, [{ from: 'Ben', to: 'Ada', amount: 5 }]);
    });

    it('settles offsetting expenses with no payment', () => {
        assert.deepEqual(assertSettles(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 20, sharers: ['Ben'] },
            { payer: 'Ben', amount: 20, sharers: ['Ada'] }
        ]), []);
    });

    it('nets several expenses into one payment per debtor when one person paid', () => {
        const payments = assertSettles(['Ada', 'Ben', 'Cara'], [
            { payer: 'Ada', amount: 30, sharers: ['Ada', 'Ben', 'Cara'] },
            { payer: 'Ada', amount: 12, sharers: ['Ben', 'Cara'] }
        ]);
        assert.deepEqual(payments, [
            { from: 'Ben', to: 'Ada', amount: 16 },
            { from: 'Cara', to: 'Ada', amount: 16 }
        ]);
    });

    it('settles a chain of debts without inventing money', () => {
        const people = ['Ada', 'Ben', 'Cara'];
        const payments = assertSettles(people, [
            { payer: 'Ada', amount: 30, sharers: ['Ben'] },
            { payer: 'Ben', amount: 18, sharers: ['Cara'] }
        ]);
        const net = netFromPayments(people, payments);
        assert.equal(net.Ada, 3000);
        assert.equal(net.Ben, -1200);
        assert.equal(net.Cara, -1800);
    });

    it('pays every creditor when several people are owed', () => {
        const people = ['Ada', 'Ben', 'Cara', 'Dev'];
        assertSettles(people, [
            { payer: 'Ada', amount: 40, sharers: ['Cara', 'Dev'] },
            { payer: 'Ben', amount: 20, sharers: ['Cara', 'Dev'] }
        ]);
    });

    it('ignores a zero-balance person in the payment list', () => {
        const payments = assertSettles(['Ada', 'Ben', 'Cara'], [
            { payer: 'Ada', amount: 15, sharers: ['Ada', 'Ben'] }
        ]);
        assert.equal(payments.some(payment => payment.from === 'Cara' || payment.to === 'Cara'), false);
    });

    it('does not create a payment from a person to themselves', () => {
        const payments = assertSettles(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 9, sharers: ['Ada', 'Ben'] },
            { payer: 'Ben', amount: 9, sharers: ['Ada', 'Ben'] }
        ]);
        assert.deepEqual(payments, []);
    });

    it('handles a payer who is not sharing the bill', () => {
        const payments = assertSettles(['Ada', 'Ben', 'Cara'], [
            { payer: 'Ada', amount: 24, sharers: ['Ben', 'Cara'] }
        ]);
        assert.deepEqual(payments, [
            { from: 'Ben', to: 'Ada', amount: 12 },
            { from: 'Cara', to: 'Ada', amount: 12 }
        ]);
    });

    it('skips invalid expenses instead of producing NaN or infinite payments', () => {
        const people = ['Ada', 'Ben'];
        const payments = calculateSettlements(people, [
            { payer: 'Ada', amount: 10, sharers: [] },
            { payer: 'Ada', amount: Number.NaN, sharers: ['Ben'] },
            { payer: 'Ada', amount: Number.POSITIVE_INFINITY, sharers: ['Ben'] },
            { payer: 'Ada', amount: -5, sharers: ['Ben'] },
            { payer: 'Zoe', amount: 8, sharers: ['Ben'] },
            { payer: 'Ada', amount: 8, sharers: ['Zoe'] },
            null
        ]);
        assert.deepEqual(payments, []);
        payments.forEach(payment => {
            assert.equal(Number.isFinite(payment.amount), true);
        });
    });

    it('does not double-count a duplicated sharer', () => {
        const payments = assertSettles(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 10, sharers: ['Ben', 'Ben'] }
        ]);
        assert.deepEqual(payments, [{ from: 'Ben', to: 'Ada', amount: 10 }]);
    });

    it('keeps settlement amounts stable regardless of tiny floating-point noise', () => {
        const people = ['Ada', 'Ben', 'Cara'];
        const payments = assertSettles(people, [
            { payer: 'Ada', amount: 0.1 + 0.2, sharers: people }
        ]);
        const total = payments.reduce((sum, payment) => sum + cents(payment.amount), 0);
        assert.equal(total, 20);
    });

    it('settles the maximum group without leaving a remainder', () => {
        const people = Array.from({ length: 15 }, (_, index) => `P${index + 1}`);
        const expenses = Array.from({ length: 30 }, (_, index) => ({
            payer: people[index % people.length],
            amount: 10.01 + (index % 7) * 0.03,
            sharers: people.filter((_, personIndex) => (personIndex + index) % 3 !== 0)
        }));
        const payments = assertSettles(people, expenses);
        assert.ok(payments.length <= people.length - 1);
    });

    it('uses deterministic payment order', () => {
        const people = ['Cara', 'Ada', 'Ben'];
        const expenses = [
            { payer: 'Ada', amount: 9, sharers: people },
            { payer: 'Ben', amount: 6, sharers: ['Cara'] }
        ];
        assert.deepEqual(calculateSettlements(people, expenses), calculateSettlements(people, expenses));
    });

    it('ignores blank, duplicate, and non-text names when building balances', () => {
        const balances = calculateBalances(['Ada', 'Ada', '', 12, null], [
            { payer: 'Ada', amount: 9, sharers: ['Ada', 12, null, 'Ben'] }
        ]);
        assert.deepEqual(balances, { Ada: 0 });
    });

    it('treats missing people or expenses as an empty settlement', () => {
        assert.deepEqual(calculateSettlements(null, null), []);
        assert.deepEqual(calculateBalances(undefined, undefined), {});
        assert.equal(toCents('nope'), null);
        assert.equal(toCents(1.235), 124);
    });

    it('breaks equal settlement amounts by name', () => {
        const payments = assertSettles(['Cara', 'Ben', 'Ada'], [
            { payer: 'Ada', amount: 10, sharers: ['Ben', 'Cara'] }
        ]);
        assert.deepEqual(payments, [
            { from: 'Ben', to: 'Ada', amount: 5 },
            { from: 'Cara', to: 'Ada', amount: 5 }
        ]);
        const owed = assertSettles(['Cara', 'Ben', 'Dev'], [
            { payer: 'Cara', amount: 5, sharers: ['Dev'] },
            { payer: 'Ben', amount: 5, sharers: ['Dev'] }
        ]);
        assert.deepEqual(owed, [
            { from: 'Dev', to: 'Ben', amount: 5 },
            { from: 'Dev', to: 'Cara', amount: 5 }
        ]);
    });

    it('skips an expense that has no sharer list', () => {
        assert.deepEqual(calculateSettlements(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 10 }
        ]), []);
    });

    it('exposes the settlement API to the browser', () => {
        const source = fs.readFileSync(path.join(__dirname, '..', '..', 'shared', 'settlements.js'), 'utf8');
        const context = {};
        context.globalThis = context;
        vm.runInNewContext(source, context);
        assert.equal(typeof context.SplitSettlements.calculateSettlements, 'function');
        assert.deepEqual(JSON.parse(JSON.stringify(context.SplitSettlements.calculateSettlements(['Ada', 'Ben'], [
            { payer: 'Ada', amount: 8, sharers: ['Ada', 'Ben'] }
        ]))), [{ from: 'Ben', to: 'Ada', amount: 4 }]);
    });
});
