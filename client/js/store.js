const store = {
    state: {
        id: null,
        name: '',
        people: [],
        expenses: [],
        createdAt: null,
        expiresAt: null,
        currentTab: 'People',
        loading: true,
        notice: ''
    },
    payloadBytes(people, expenses) {
        return SplitValidation.utf8Bytes(JSON.stringify({ people, expenses }));
    },
    dataSizeLabel() {
        return `${this.payloadBytes(this.state.people, this.state.expenses)} / ${SplitLimits.MAX_DATA_BYTES} bytes`;
    },
    expiryLabel() {
        if (!this.state.expiresAt) {
            return 'in 3 months';
        }
        return new Date(this.state.expiresAt).toLocaleDateString();
    },
    wouldExceedLimit(people, expenses) {
        return this.payloadBytes(people, expenses) > SplitLimits.MAX_DATA_BYTES;
    },
    addPerson(name) {
        const people = this.state.people.concat(name);
        if (this.wouldExceedLimit(people, this.state.expenses)) {
            return 'This event is at the 2KB data limit.';
        }
        this.state.people.push(name);
        this.saveState();
        return '';
    },
    removePerson(index) {
        const person = this.state.people[index];
        this.state.expenses = this.state.expenses.filter(exp => exp.payer !== person && !exp.sharers.includes(person));
        this.state.people.splice(index, 1);
        this.saveState();
    },
    addExpense(expense) {
        const expenses = this.state.expenses.concat(expense);
        if (this.wouldExceedLimit(this.state.people, expenses)) {
            return 'This event is at the 2KB data limit.';
        }
        this.state.expenses.push(expense);
        this.saveState();
        return '';
    },
    removeExpense(index) {
        this.state.expenses.splice(index, 1);
        this.saveState();
    },
    getCurrentTab() {
        return this.state.currentTab;
    },
    setCurrentTab(tab) {
        this.state.currentTab = this.normalizeTab(tab);
        if (this.state.id) {
            this.writeEventUrl();
        }
    },
    normalizeTab(tab) {
        const wanted = String(tab || '').toLowerCase();
        if (wanted === 'expenses') {
            return 'Expenses';
        }
        if (wanted === 'settlements') {
            return 'Settlements';
        }
        return 'People';
    },
    tabFromUrl() {
        return this.normalizeTab(new URLSearchParams(window.location.search).get('tab'));
    },
    writeEventUrl() {
        const url = new URL(window.location.href);
        if (this.state.id) {
            url.searchParams.set('s', this.state.id);
            url.searchParams.set('tab', this.state.currentTab.toLowerCase());
        }
        url.hash = '';
        history.replaceState(null, '', url);
    },
    exportData() {
        return {
            name: this.state.name,
            people: this.state.people.slice(),
            expenses: this.state.expenses.map(expense => ({
                id: expense.id,
                payer: expense.payer,
                amount: expense.amount,
                description: expense.description,
                sharers: expense.sharers.slice()
            }))
        };
    },
    exportFileName() {
        const slug = String(this.state.name || 'event')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '');
        return `${slug || 'event'}.json`;
    },
    exportJsonText() {
        return JSON.stringify(this.exportData(), null, 2);
    },
    async importData(raw) {
        const split = SplitValidation.validateSplit(raw);
        if (!split) {
            return 'That file is not a valid event.';
        }
        if (split.tooLarge) {
            return 'This event exceeds the 2KB data limit.';
        }
        const previousPeople = this.state.people;
        const previousExpenses = this.state.expenses;
        this.state.people = split.people;
        this.state.expenses = split.expenses;
        await this.saveState();
        if (!this.state.id) {
            return this.state.notice || 'Could not import this event.';
        }
        if (this.state.notice) {
            this.state.people = previousPeople;
            this.state.expenses = previousExpenses;
            return this.state.notice;
        }
        return '';
    },
    shareUrl() {
        const url = new URL(window.location.href);
        if (this.state.id) {
            url.searchParams.set('s', this.state.id);
            url.searchParams.set('tab', this.state.currentTab.toLowerCase());
        }
        url.hash = '';
        return url.toString();
    },
    clearSplitFromUrl() {
        const url = new URL(window.location.href);
        url.searchParams.delete('s');
        url.searchParams.delete('tab');
        url.hash = '';
        history.replaceState(null, '', url);
    },
    async saveState() {
        if (!this.state.id) {
            return;
        }
        try {
            const response = await fetch(`/api/splits/${encodeURIComponent(this.state.id)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    people: this.state.people,
                    expenses: this.state.expenses
                })
            });
            if (response.status === 413) {
                this.state.notice = 'This event is at the 2KB data limit.';
                return;
            }
            if (response.status === 410 || response.status === 404 || response.status === 400) {
                recentExpenses.forget(this.state.id);
                this.resetToCreate();
                this.state.notice = response.status === 410
                    ? 'This event has expired.'
                    : 'That event could not be found.';
                return;
            }
            if (!response.ok) {
                throw new Error('Save failed');
            }
            this.state.notice = '';
        } catch (error) {
            this.state.notice = 'Could not save this event.';
        }
    },
    async createSplit(name) {
        const response = await fetch('/api/splits', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name })
        });
        if (!response.ok) {
            throw new Error('Create failed');
        }
        return response.json();
    },
    applySplit(split, tab) {
        this.state.id = split.id;
        this.state.name = split.name || 'Untitled';
        this.state.people = Array.isArray(split.people) ? split.people : [];
        this.state.expenses = Array.isArray(split.expenses) ? split.expenses : [];
        this.state.createdAt = split.createdAt || null;
        this.state.expiresAt = split.expiresAt || null;
        this.state.currentTab = this.normalizeTab(tab);
        recentExpenses.remember(split);
        this.writeEventUrl();
    },
    resetToCreate() {
        this.state.id = null;
        this.state.name = '';
        this.state.people = [];
        this.state.expenses = [];
        this.state.createdAt = null;
        this.state.expiresAt = null;
        this.state.currentTab = 'People';
        this.state.notice = '';
        this.clearSplitFromUrl();
    },
    async discardMissingRecent() {
        const items = recentExpenses.list();
        const missing = [];
        const live = [];
        await Promise.all(items.map(async item => {
            try {
                const response = await fetch(`/api/splits/${encodeURIComponent(item.id)}`);
                if (response.status === 400 || response.status === 404 || response.status === 410) {
                    missing.push(item.id);
                    return;
                }
                if (response.ok) {
                    live.push(await response.json());
                }
            } catch (error) {
                // Keep the saved link when the check does not finish.
            }
        }));
        live.forEach(split => recentExpenses.refresh(split));
        if (missing.length) {
            recentExpenses.drop(missing);
        }
    },
    async loadState() {
        this.state.loading = true;
        try {
            const params = new URLSearchParams(window.location.search);
            const id = params.get('s');
            if (!id) {
                this.resetToCreate();
                return;
            }
            const response = await fetch(`/api/splits/${encodeURIComponent(id)}`);
            if (response.status === 410) {
                recentExpenses.forget(id);
                this.resetToCreate();
                this.state.notice = 'This event has expired.';
                return;
            }
            if (response.status === 404 || response.status === 400) {
                recentExpenses.forget(id);
                this.resetToCreate();
                this.state.notice = 'That event could not be found.';
                return;
            }
            if (!response.ok) {
                throw new Error('Load failed');
            }
            this.applySplit(await response.json(), this.tabFromUrl());
            this.state.notice = '';
        } catch (error) {
            this.resetToCreate();
            this.state.notice = 'Could not load this event.';
        } finally {
            this.state.loading = false;
        }
    }
};

if (typeof module === 'object' && module.exports) {
    module.exports = store;
}
