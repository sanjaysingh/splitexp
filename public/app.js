const MAX_DATA_BYTES = 2048;
const MAX_PEOPLE = 15;
const MAX_EXPENSES = 30;
const MAX_NAME_LENGTH = 50;
const MAX_DESCRIPTION_LENGTH = 50;
const RECENT_STORAGE_KEY = 'splitexp-recent';

const recentExpenses = {
    read() {
        try {
            const parsed = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]');
            return Array.isArray(parsed) ? parsed.filter(item => item && item.id && item.name) : [];
        } catch (error) {
            return [];
        }
    },
    write(items) {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(items));
    },
    list() {
        const now = Date.now();
        const items = this.read().filter(item => !item.expiresAt || item.expiresAt > now);
        this.write(items);
        return items;
    },
    remember(split) {
        if (!split || !split.id) {
            return;
        }
        const next = [{
            id: split.id,
            name: split.name || 'Untitled',
            createdAt: split.createdAt || Date.now(),
            expiresAt: split.expiresAt || null
        }].concat(this.read().filter(item => item.id !== split.id));
        this.write(next.slice(0, 20));
    },
    forget(id) {
        this.write(this.read().filter(item => item.id !== id));
    },
    href(id) {
        return `/?s=${encodeURIComponent(id)}`;
    },
    expiryLabel(item) {
        if (!item.expiresAt) {
            return 'Expires in 30 days';
        }
        return `Expires ${new Date(item.expiresAt).toLocaleDateString()}`;
    }
};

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
        return new TextEncoder().encode(JSON.stringify({ people, expenses })).length;
    },
    dataSizeLabel() {
        return `${this.payloadBytes(this.state.people, this.state.expenses)} / ${MAX_DATA_BYTES} bytes`;
    },
    expiryLabel() {
        if (!this.state.expiresAt) {
            return 'in 30 days';
        }
        return new Date(this.state.expiresAt).toLocaleDateString();
    },
    wouldExceedLimit(people, expenses) {
        return this.payloadBytes(people, expenses) > MAX_DATA_BYTES;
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
        this.state.currentTab = tab;
    },
    shareUrl() {
        const url = new URL(window.location.href);
        if (this.state.id) {
            url.searchParams.set('s', this.state.id);
        }
        url.hash = '';
        return url.toString();
    },
    clearSplitFromUrl() {
        const url = new URL(window.location.href);
        url.searchParams.delete('s');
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
            if (response.status === 410) {
                this.resetToCreate();
                this.state.notice = 'This event has expired.';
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
    applySplit(split) {
        this.state.id = split.id;
        this.state.name = split.name || 'Untitled';
        this.state.people = Array.isArray(split.people) ? split.people : [];
        this.state.expenses = Array.isArray(split.expenses) ? split.expenses : [];
        this.state.createdAt = split.createdAt || null;
        this.state.expiresAt = split.expiresAt || null;
        this.state.currentTab = 'People';
        recentExpenses.remember(split);
        const url = new URL(window.location.href);
        url.searchParams.set('s', split.id);
        url.hash = '';
        history.replaceState(null, '', url);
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
            this.applySplit(await response.json());
            this.state.notice = '';
        } catch (error) {
            this.resetToCreate();
            this.state.notice = 'Could not load this event.';
        } finally {
            this.state.loading = false;
        }
    }
};

// Vue Components
Vue.component('people', {
    template: `
    <div>
        <h2>People</h2>
        <p class="lede">Add everyone once. Enter works too.</p>
        <div class="field-block" style="margin-top: 12px;">
            <div class="row">
                <input v-model="newPerson" required
                       class="input"
                       :class="{ 'is-invalid': personError }"
                       placeholder="Enter person's name"
                       maxlength="50"
                       autocomplete="off"
                       aria-describedby="person-error"
                       :aria-invalid="personError ? 'true' : 'false'"
                       @input="personError = ''"
                       @keyup.enter="addPerson">
                <button @click="addPerson" class="btn btn-icon btn-primary" aria-label="Add person" title="Add person">
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>
                </button>
            </div>
            <p v-if="personError" id="person-error" class="field-error" role="alert">{{ personError }}</p>
        </div>
        <ul class="list" v-if="store.state.people.length">
            <li v-for="(person, index) in store.state.people" :key="person">
                <span>{{ person }}</span>
                <button @click="removePerson(index)" class="btn btn-icon btn-danger" :aria-label="'Remove ' + person" :title="'Remove ' + person">
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14"></path><path d="M9 7V5h6v2"></path><path d="M8 7l1 12h6l1-12"></path></svg>
                </button>
            </li>
        </ul>
        <p v-else class="empty">No people yet. Add everyone in this event, then jump to Expenses.</p>
    </div>
    `,
    data() {
        return {
            newPerson: '',
            personError: '',
            store
        };
    },
    methods: {
        addPerson() {
            const name = this.newPerson.trim();
            if (!name) {
                this.personError = 'Enter a name.';
                return;
            }
            if (name.length > MAX_NAME_LENGTH) {
                this.personError = 'Use 50 characters or fewer.';
                return;
            }
            if (this.store.state.people.length >= MAX_PEOPLE) {
                this.personError = 'This event can have up to 15 people.';
                return;
            }
            if (this.store.state.people.includes(name)) {
                this.personError = 'That person is already in this event.';
                return;
            }
            const error = this.store.addPerson(name);
            if (error) {
                this.personError = error;
                return;
            }
            this.personError = '';
            this.newPerson = '';
        },
        removePerson(index) {
            this.store.removePerson(index);
        }
    }
});


Vue.component('expenses', {
    template: `
    <div>
        <h2>Expenses</h2>
        <div v-if="!store.state.people.length" class="empty">
            Add people first, then come back here.
            <button class="btn btn-icon btn-ghost" @click="goToPeople" aria-label="Go to People" title="Go to People">
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"></circle><path d="M3.5 19a5.5 5.5 0 0 1 11 0"></path><circle cx="17" cy="9" r="2.2"></circle><path d="M16 19a4.2 4.2 0 0 1 5 0"></path></svg>
            </button>
        </div>
        <section v-else class="add-panel" aria-labelledby="add-expense-heading">
            <div class="section-head">
                <h3 id="add-expense-heading">Add expense</h3>
                <p class="muted">Who paid, how much, and who shares it.</p>
            </div>
            <div class="expense-grid">
                <div class="field-block">
                    <label class="field-label" for="expense-payer">Paid by</label>
                    <select id="expense-payer" v-model="payer" required class="select"
                            :class="{ 'is-invalid': errors.payer }"
                            aria-describedby="payer-error"
                            :aria-invalid="errors.payer ? 'true' : 'false'"
                            @change="errors.payer = ''">
                        <option disabled value="">Select payer</option>
                        <option v-for="person in store.state.people" :value="person">{{ person }}</option>
                    </select>
                    <p v-if="errors.payer" id="payer-error" class="field-error" role="alert">{{ errors.payer }}</p>
                </div>
                <div class="field-block">
                    <label class="field-label" for="expense-amount">Amount</label>
                    <input id="expense-amount" v-model="amount" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00" required
                           class="input"
                           :class="{ 'is-invalid': errors.amount }"
                           aria-describedby="amount-error"
                           :aria-invalid="errors.amount ? 'true' : 'false'"
                           @input="errors.amount = ''">
                    <p v-if="errors.amount" id="amount-error" class="field-error" role="alert">{{ errors.amount }}</p>
                </div>
            </div>
            <div class="field-block">
                <label class="field-label" for="expense-description">What for?</label>
                <input id="expense-description" v-model="description" type="text" placeholder="Dinner, taxi, groceries" required
                       class="input"
                       maxlength="50"
                       :class="{ 'is-invalid': errors.description }"
                       aria-describedby="description-error"
                       :aria-invalid="errors.description ? 'true' : 'false'"
                       @input="errors.description = ''"
                       @keyup.enter="addExpense">
                <p v-if="errors.description" id="description-error" class="field-error" role="alert">{{ errors.description }}</p>
            </div>
            <div class="toolbar">
                <h3>Split among</h3>
                <button class="btn btn-icon btn-ghost" @click="toggleSelectAll({ target: { checked: !selectAll } })"
                        :aria-label="selectAll ? 'Clear sharers' : 'Select everyone'"
                        :title="selectAll ? 'Clear sharers' : 'Select everyone'">
                    <svg v-if="selectAll" class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"></path></svg>
                    <svg v-else class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"></circle><path d="M3.5 19a5.5 5.5 0 0 1 11 0"></path><circle cx="17" cy="9" r="2.2"></circle><path d="M16 19a4.2 4.2 0 0 1 5 0"></path></svg>
                </button>
            </div>
            <div class="chips" :class="{ 'is-invalid': errors.sharers }">
                <button v-for="person in store.state.people" :key="person"
                        type="button"
                        class="chip"
                        :class="{ 'is-on': sharers.includes(person) }"
                        @click="toggleSharer(person)">
                    {{ person }}
                </button>
            </div>
            <p v-if="errors.sharers" id="sharers-error" class="field-error" role="alert">{{ errors.sharers }}</p>
            <div class="toolbar add-actions">
                <span class="muted">Save this expense to the list</span>
                <button @click="addExpense" class="btn btn-icon btn-primary" aria-label="Add expense" title="Add expense">
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>
                </button>
            </div>
            <p v-if="errors.form" class="field-error" role="alert">{{ errors.form }}</p>
        </section>
        <section class="list-panel" aria-labelledby="expense-list-heading">
            <div class="section-head">
                <h3 id="expense-list-heading">Recorded expenses</h3>
                <span class="meta">{{ store.state.expenses.length }} {{ store.state.expenses.length === 1 ? 'item' : 'items' }}</span>
            </div>
            <ul class="list" v-if="store.state.expenses.length">
                <li v-for="(expense, index) in store.state.expenses" :key="expense.id">
                    <div class="expense-copy">
                        <strong>{{ expense.description }} · {{ expense.amount }}</strong>
                        <span class="muted">{{ expense.payer }} paid · {{ expense.sharers.join(', ') }}</span>
                    </div>
                    <button @click="removeExpense(index)" class="btn btn-icon btn-danger" :aria-label="'Remove ' + expense.description" :title="'Remove ' + expense.description">
                        <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14"></path><path d="M9 7V5h6v2"></path><path d="M8 7l1 12h6l1-12"></path></svg>
                    </button>
                </li>
            </ul>
            <p v-else class="empty">No expenses recorded yet.</p>
        </section>
    </div>
    `,
    data() {
        return {
            amount: 0,
            payer: '',
            description: '',
            sharers: [],
            selectAll: true,
            errors: {
                payer: '',
                amount: '',
                description: '',
                sharers: '',
                form: ''
            },
            store
        };
    },
    mounted() {
        this.selectAllSharers(); 
        this.resetInputs();
    },
    methods: {
        addExpense() {
            const amount = Number(this.amount);
            const description = this.description.trim();
            this.errors = {
                payer: this.payer ? '' : 'Choose who paid.',
                amount: Number.isFinite(amount) && amount > 0 ? '' : 'Enter an amount greater than 0.',
                description: !description ? 'Describe the expense.' : description.length > MAX_DESCRIPTION_LENGTH ? 'Use 50 characters or fewer.' : '',
                sharers: this.sharers.length ? '' : 'Select at least one person.',
                form: ''
            };
            if (this.errors.payer || this.errors.amount || this.errors.description || this.errors.sharers) {
                return;
            }
            if (this.store.state.expenses.length >= MAX_EXPENSES) {
                this.errors.form = 'This event can have up to 30 expenses.';
                return;
            }
            const newExpense = {
                id: this.nextExpenseId(),
                payer: this.payer,
                amount,
                description,
                sharers: this.sharers.slice()
            };
            const error = this.store.addExpense(newExpense);
            if (error) {
                this.errors.form = error;
                return;
            }
            this.resetInputs();
        },
        removeExpense(index) {
            this.store.removeExpense(index);
        },
        nextExpenseId() {
            return this.store.state.expenses.reduce((maxId, expense) => {
                return Math.max(maxId, Number(expense.id) || 0);
            }, 0) + 1;
        },
        selectAllSharers() {
            this.selectAll = true;
            this.sharers = this.store.state.people.slice();
        },
        resetInputs() {
            if(this.payer == '' && store.state.people.length > 0) {
                this.payer = store.state.people[0];
            }

            this.amount = '';
            this.description = '';
            this.errors = {
                payer: '',
                amount: '',
                description: '',
                sharers: '',
                form: ''
            };
        },
        toggleSelectAll(event) {
            this.selectAll = event.target.checked;
            this.sharers = this.selectAll ? store.state.people.slice() : [];
            this.errors.sharers = '';
        },
        toggleSharer(person) {
            if (this.sharers.includes(person)) {
                this.sharers = this.sharers.filter(name => name !== person);
            } else {
                this.sharers = this.sharers.concat(person);
            }
            this.selectAll = this.sharers.length === this.store.state.people.length;
            this.errors.sharers = '';
        },
        goToPeople() {
            this.store.setCurrentTab('People');
        }
    }
});

Vue.component('settlements', {
    template: `
    <div>
        <h2>Settlements</h2>
        <p class="lede">The shortest set of payments to settle this event.</p>
        <ul class="list" v-if="payments.length">
            <li v-for="payment in payments" :key="payment.from + payment.to" class="settle-item">
                <span>{{ payment.from }} pays {{ payment.to }}</span>
                <span class="amount">{{ payment.amount.toFixed(2) }}</span>
            </li>
        </ul>
        <p v-else class="empty">Nothing to settle yet.</p>
    </div>
    `,
    computed: {
        payments() {
            const balances = {};
            store.state.people.forEach(person => {
                balances[person] = 0;
            });
            store.state.expenses.forEach(expense => {
                const amountPerPerson = expense.amount / expense.sharers.length;
                expense.sharers.forEach(person => {
                    balances[person] -= amountPerPerson;
                });
                balances[expense.payer] += expense.amount;
            });

            const debtors = Object.keys(balances)
                .filter(person => balances[person] < 0)
                .map(person => ({ name: person, amount: -balances[person] }));
            const creditors = Object.keys(balances)
                .filter(person => balances[person] > 0)
                .map(person => ({ name: person, amount: balances[person] }));

            let transactions = [];
            while (debtors.length && creditors.length) {
                let debtor = debtors[0];
                let creditor = creditors[0];
                let amount = Math.min(debtor.amount, creditor.amount);

                transactions.push({ from: debtor.name, to: creditor.name, amount });
                debtor.amount -= amount;
                creditor.amount -= amount;

                if (debtor.amount === 0) debtors.shift();
                if (creditor.amount === 0) creditors.shift();
            }

            return transactions;
        }
    }
});

// Vue instance
new Vue({
    el: '#app',
    data: {
        tabs: ['People', 'Expenses', 'Settlements'],
        store,
        newSplitName: '',
        createError: '',
        copyError: '',
        copied: false,
        copyTimer: null,
        recentExpenses: []
    },
    computed: {
        currentTabComponent() {
            return this.store.getCurrentTab().toLowerCase();
        },
        currentTab() {
            return this.store.getCurrentTab();
        }
    },
    methods: {
        setCurrentTab(tab) {
            this.store.setCurrentTab(tab);
        },
        async createSplit() {
            const name = this.newSplitName.trim();
            this.createError = '';
            this.store.state.notice = '';
            if (!name) {
                this.createError = 'Enter an event name.';
                return;
            }
            if (name.length > MAX_NAME_LENGTH) {
                this.createError = 'Use 50 characters or fewer.';
                return;
            }
            try {
                const split = await this.store.createSplit(name);
                recentExpenses.remember(split);
                this.recentExpenses = recentExpenses.list();
                this.store.applySplit(split);
                this.newSplitName = '';
            } catch (error) {
                this.createError = 'Could not create this event.';
            }
        },
        recentHref(id) {
            return recentExpenses.href(id);
        },
        recentExpiry(item) {
            return recentExpenses.expiryLabel(item);
        },
        refreshRecent() {
            this.recentExpenses = recentExpenses.list();
        },
        async copyShareLink() {
            try {
                await navigator.clipboard.writeText(this.store.shareUrl());
                this.copied = true;
                if (this.copyTimer) {
                    clearTimeout(this.copyTimer);
                }
                this.copyTimer = setTimeout(() => {
                    this.copied = false;
                    this.copyTimer = null;
                }, 2000);
            } catch (error) {
                this.copyError = 'Copy this page URL to share the event.';
            }
        }
    },
    created() {
        this.refreshRecent();
        this.store.loadState().then(() => {
            this.refreshRecent();
        });
    }
});
