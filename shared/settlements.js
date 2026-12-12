(function (factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    globalThis.SplitSettlements = api;
})(function () {
    function toCents(amount) {
        const value = Number(amount);
        if (!Number.isFinite(value)) {
            return null;
        }
        return Math.round(value * 100);
    }

    function uniqueKnownSharers(sharers, peopleSet) {
        const unique = [];
        const seen = new Set();
        (sharers || []).forEach(person => {
            if (typeof person !== 'string' || !peopleSet.has(person) || seen.has(person)) {
                return;
            }
            seen.add(person);
            unique.push(person);
        });
        return unique;
    }

    function calculateBalances(people, expenses) {
        const balances = {};
        const peopleSet = new Set();
        (people || []).forEach(person => {
            if (typeof person !== 'string' || !person || peopleSet.has(person)) {
                return;
            }
            peopleSet.add(person);
            balances[person] = 0;
        });

        (expenses || []).forEach(expense => {
            if (!expense || typeof expense !== 'object') {
                return;
            }
            const total = toCents(expense.amount);
            if (total === null || total <= 0 || !peopleSet.has(expense.payer)) {
                return;
            }
            const sharers = uniqueKnownSharers(expense.sharers, peopleSet);
            if (!sharers.length) {
                return;
            }
            const base = Math.floor(total / sharers.length);
            let remainder = total % sharers.length;
            sharers.forEach(person => {
                const share = base + (remainder > 0 ? 1 : 0);
                if (remainder > 0) {
                    remainder -= 1;
                }
                balances[person] -= share;
            });
            balances[expense.payer] += total;
        });

        return balances;
    }

    function calculateSettlements(people, expenses) {
        const balances = calculateBalances(people, expenses);
        const debtors = Object.keys(balances)
            .filter(person => balances[person] < 0)
            .map(person => ({ name: person, amount: -balances[person] }))
            .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
        const creditors = Object.keys(balances)
            .filter(person => balances[person] > 0)
            .map(person => ({ name: person, amount: balances[person] }))
            .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));

        const transactions = [];
        let debtorIndex = 0;
        let creditorIndex = 0;
        while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
            const debtor = debtors[debtorIndex];
            const creditor = creditors[creditorIndex];
            const amount = Math.min(debtor.amount, creditor.amount);
            transactions.push({
                from: debtor.name,
                to: creditor.name,
                amount: amount / 100
            });
            debtor.amount -= amount;
            creditor.amount -= amount;
            if (debtor.amount === 0) {
                debtorIndex += 1;
            }
            if (creditor.amount === 0) {
                creditorIndex += 1;
            }
        }
        return transactions;
    }

    return { calculateBalances, calculateSettlements, toCents };
});
