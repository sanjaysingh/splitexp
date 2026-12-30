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
        <section v-else class="add-panel" :class="{ 'is-collapsed': !addPanelOpen }" aria-labelledby="add-expense-heading">
            <button type="button" class="add-panel-toggle" @click="toggleAddPanel"
                    :aria-expanded="addPanelOpen ? 'true' : 'false'"
                    aria-controls="add-expense-form">
                <span class="add-panel-toggle-copy">
                    <h3 id="add-expense-heading">Add expense</h3>
                    <p class="muted">{{ addPanelOpen ? 'Who paid, how much, and who shares it.' : 'Open to add another expense.' }}</p>
                </span>
                <svg class="icon add-panel-chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
            </button>
            <div v-show="addPanelOpen" id="add-expense-form">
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
            </div>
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
                        <span class="muted">{{ expenseShareLabel(expense) }}</span>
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
            addPanelOpen: store.state.expenses.length === 0,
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
        this.addPanelOpen = this.store.state.expenses.length === 0;
    },
    methods: {
        addExpense() {
            const amount = Number(this.amount);
            const description = this.description.trim();
            this.errors = {
                payer: this.payer ? '' : 'Choose who paid.',
                amount: Number.isFinite(amount) && amount > 0 ? '' : 'Enter an amount greater than 0.',
                description: !description ? 'Describe the expense.' : description.length > SplitLimits.MAX_DESCRIPTION_LENGTH ? 'Use 50 characters or fewer.' : '',
                sharers: this.sharers.length ? '' : 'Select at least one person.',
                form: ''
            };
            if (this.errors.payer || this.errors.amount || this.errors.description || this.errors.sharers) {
                return;
            }
            if (this.store.state.expenses.length >= SplitLimits.MAX_EXPENSES) {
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
            if (this.store.state.expenses.length >= SplitLimits.MAX_EXPENSES) {
                this.addPanelOpen = false;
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
            if (this.payer == '' && store.state.people.length > 0) {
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
        },
        toggleAddPanel() {
            this.addPanelOpen = !this.addPanelOpen;
        },
        expenseShareLabel(expense) {
            const people = this.store.state.people;
            const sharerSet = new Set(expense.sharers);
            const sharers = people.filter(name => sharerSet.has(name));
            const payer = expense.payer;
            if (people.length && sharers.length === people.length) {
                return `${payer} paid for all`;
            }
            if (!sharers.length) {
                return `${payer} paid`;
            }
            if (sharers.length === 1) {
                return `${payer} paid for ${sharers[0]}`;
            }
            if (sharers.length === 2) {
                return `${payer} paid for ${sharers[0]} and ${sharers[1]}`;
            }
            const tail = sharers[sharers.length - 1];
            return `${payer} paid for ${sharers.slice(0, -1).join(', ')} and ${tail}`;
        }
    }
});
