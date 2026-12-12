// Toast notification system
const toast = {
    state: {
        message: '',
        visible: false,
        timeout: null
    },
    show(message) {
        this.state.message = message;
        this.state.visible = true;

        // Immediately update the DOM
        const toastEl = document.getElementById('toast');
        if (toastEl && window.toastVue) {
            window.toastVue.toastMessage = message;
            toastEl.classList.add('is-visible');
        }

        if (this.state.timeout) {
            clearTimeout(this.state.timeout);
        }
        this.state.timeout = setTimeout(() => {
            this.state.visible = false;
            if (toastEl) {
                toastEl.classList.remove('is-visible');
            }
        }, 3000);
    }
};

const MAX_DATA_BYTES = 2048;

const store = {
    state: {
        id: null,
        name: '',
        people: [],
        expenses: [],
        createdAt: null,
        expiresAt: null,
        currentTab: 'People',
        loading: true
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
            toast.show('This split is at the 2KB data limit.');
            return false;
        }
        this.state.people.push(name);
        this.saveState();
        return true;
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
            toast.show('This split is at the 2KB data limit.');
            return false;
        }
        this.state.expenses.push(expense);
        this.saveState();
        return true;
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
                toast.show('This split is at the 2KB data limit.');
                return;
            }
            if (response.status === 410) {
                toast.show('This split has expired.');
                this.resetToCreate();
                return;
            }
            if (!response.ok) {
                throw new Error('Save failed');
            }
        } catch (error) {
            toast.show('Could not save this split.');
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
                toast.show('This split has expired.');
                this.resetToCreate();
                return;
            }
            if (response.status === 404 || response.status === 400) {
                toast.show('That split could not be found.');
                this.resetToCreate();
                return;
            }
            if (!response.ok) {
                throw new Error('Load failed');
            }
            this.applySplit(await response.json());
        } catch (error) {
            toast.show('Could not load split data.');
            this.resetToCreate();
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
        <div class="row" style="margin-top: 12px;">
            <input v-model="newPerson" required
                   class="input"
                   placeholder="Enter person's name"
                   autocomplete="off"
                   @keyup.enter="addPerson">
            <button @click="addPerson" class="btn btn-icon btn-primary" aria-label="Add person" title="Add person">
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>
            </button>
        </div>
        <ul class="list" v-if="store.state.people.length">
            <li v-for="(person, index) in store.state.people" :key="person">
                <span>{{ person }}</span>
                <button @click="removePerson(index)" class="btn btn-icon btn-danger" :aria-label="'Remove ' + person" :title="'Remove ' + person">
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14"></path><path d="M9 7V5h6v2"></path><path d="M8 7l1 12h6l1-12"></path></svg>
                </button>
            </li>
        </ul>
        <p v-else class="empty">No people yet. Add the group, then jump to Expenses.</p>
    </div>
    `,
    data() {
        return {
            newPerson: '',
            store
        };
    },
    methods: {
        addPerson() {
            if (!this.newPerson.trim()) {
                toast.show('Please enter a name.');
                return;
            }
            if (this.store.addPerson(this.newPerson.trim())) {
                this.newPerson = ''; // Clear the input after adding the person
            }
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
        <p class="lede">Who paid, how much, and who shares it.</p>
        <div v-if="!store.state.people.length" class="empty">
            Add people first, then come back here.
            <button class="btn btn-icon btn-ghost" @click="goToPeople" aria-label="Go to People" title="Go to People">
                <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"></circle><path d="M3.5 19a5.5 5.5 0 0 1 11 0"></path><circle cx="17" cy="9" r="2.2"></circle><path d="M16 19a4.2 4.2 0 0 1 5 0"></path></svg>
            </button>
        </div>
        <div v-else>
            <div class="expense-grid">
                <select v-model="payer" required class="select">
                    <option disabled value="">Select payer</option>
                    <option v-for="person in store.state.people" :value="person">{{ person }}</option>
                </select>
                <input v-model.number="amount" type="number" inputmode="decimal" placeholder="Amount" required
                       class="input">
            </div>
            <input v-model="description" type="text" placeholder="What for?" required
                   class="input"
                   @keyup.enter="addExpense">
            <div class="toolbar">
                <h3>Split among</h3>
                <button class="btn btn-icon btn-ghost" @click="toggleSelectAll({ target: { checked: !selectAll } })"
                        :aria-label="selectAll ? 'Clear sharers' : 'Select everyone'"
                        :title="selectAll ? 'Clear sharers' : 'Select everyone'">
                    <svg v-if="selectAll" class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"></path></svg>
                    <svg v-else class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3"></circle><path d="M3.5 19a5.5 5.5 0 0 1 11 0"></path><circle cx="17" cy="9" r="2.2"></circle><path d="M16 19a4.2 4.2 0 0 1 5 0"></path></svg>
                </button>
            </div>
            <div class="chips">
                <button v-for="person in store.state.people" :key="person"
                        type="button"
                        class="chip"
                        :class="{ 'is-on': sharers.includes(person) }"
                        @click="toggleSharer(person)">
                    {{ person }}
                </button>
            </div>
            <div class="toolbar">
                <span class="muted">Add this expense</span>
                <button @click="addExpense" class="btn btn-icon btn-primary" aria-label="Add expense" title="Add expense">
                    <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>
                </button>
            </div>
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
    </div>
    `,
    data() {
        return {
            amount: 0,
            payer: '',
            description: '',
            sharers: [],
            selectAll: true,
            store
        };
    },
    mounted() {
        this.selectAllSharers(); 
        this.resetInputs();
    },
    methods: {
        addExpense() {
            if (!this.payer || this.amount <= 0 || !this.description || this.sharers.length === 0) {
                toast.show('Please ensure all fields are correctly filled, and at least one person is selected to share the expense.');
                return;
            }
            const newExpense = {
                id: this.nextExpenseId(),
                payer: this.payer,
                amount: this.amount,
                description: this.description,
                sharers: this.sharers.slice()
            };
            if (this.store.addExpense(newExpense)) {
                this.resetInputs();
            }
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

            this.amount = 0;
            this.description = '';
        },
        toggleSelectAll(event) {
            this.selectAll = event.target.checked;
            this.sharers = this.selectAll ? store.state.people.slice() : [];
        },
        toggleSharer(person) {
            if (this.sharers.includes(person)) {
                this.sharers = this.sharers.filter(name => name !== person);
            } else {
                this.sharers = this.sharers.concat(person);
            }
            this.selectAll = this.sharers.length === this.store.state.people.length;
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
        <p class="lede">The shortest set of payments to settle this split.</p>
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
        copied: false,
        copyTimer: null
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
            if (!name) {
                toast.show('Please enter a split name.');
                return;
            }
            try {
                const split = await this.store.createSplit(name);
                this.store.applySplit(split);
                this.newSplitName = '';
            } catch (error) {
                toast.show('Could not create this split.');
            }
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
                toast.show('Copy this page URL to share the split.');
            }
        }
    },
    created() {
        this.store.loadState();
    }
});
