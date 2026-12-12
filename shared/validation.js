(function (factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    }
    globalThis.SplitValidation = api;
})(function () {
    const limits = (typeof module === 'object' && module.exports)
        ? require('./limits.js')
        : globalThis.SplitLimits;

    function utf8Bytes(value) {
        return new TextEncoder().encode(value).length;
    }

    function validateName(rawName) {
        if (typeof rawName !== 'string') {
            return null;
        }
        const name = rawName.trim();
        if (!name || name.length > limits.MAX_NAME_LENGTH) {
            return null;
        }
        return name;
    }

    function validateSplit(body) {
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return null;
        }
        if (!Array.isArray(body.people) || !Array.isArray(body.expenses)) {
            return null;
        }
        if (body.people.length > limits.MAX_PEOPLE || body.expenses.length > limits.MAX_EXPENSES) {
            return null;
        }

        const people = [];
        const seen = new Set();
        for (const rawName of body.people) {
            if (typeof rawName !== 'string') {
                return null;
            }
            const name = rawName.trim();
            if (!name || name.length > limits.MAX_NAME_LENGTH || seen.has(name)) {
                return null;
            }
            seen.add(name);
            people.push(name);
        }

        const expenses = [];
        for (const rawExpense of body.expenses) {
            if (!rawExpense || typeof rawExpense !== 'object' || Array.isArray(rawExpense)) {
                return null;
            }
            if (typeof rawExpense.payer !== 'string' || !seen.has(rawExpense.payer)) {
                return null;
            }
            if (
                typeof rawExpense.amount !== 'number' ||
                !Number.isFinite(rawExpense.amount) ||
                rawExpense.amount <= 0
            ) {
                return null;
            }
            if (typeof rawExpense.description !== 'string') {
                return null;
            }
            const description = rawExpense.description.trim();
            if (!description || description.length > limits.MAX_DESCRIPTION_LENGTH) {
                return null;
            }
            if (!Array.isArray(rawExpense.sharers) || rawExpense.sharers.length === 0) {
                return null;
            }
            const sharers = [];
            const sharerSet = new Set();
            for (const sharer of rawExpense.sharers) {
                if (typeof sharer !== 'string' || !seen.has(sharer) || sharerSet.has(sharer)) {
                    return null;
                }
                sharerSet.add(sharer);
                sharers.push(sharer);
            }
            expenses.push({
                id: typeof rawExpense.id === 'number' ? rawExpense.id : expenses.length + 1,
                payer: rawExpense.payer,
                amount: rawExpense.amount,
                description,
                sharers
            });
        }

        const payload = JSON.stringify({ people, expenses });
        if (utf8Bytes(payload) > limits.MAX_DATA_BYTES) {
            return { tooLarge: true };
        }

        return { people, expenses, payload };
    }

    return { utf8Bytes, validateName, validateSplit };
});
