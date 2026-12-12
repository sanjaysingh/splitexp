Vue.component('people', {
    template: `
    <div>
        <h2>People</h2>
        <p class="lede">Add everyone once. Enter works too.</p>
        <div class="field-block" style="margin-top: 12px;">
            <div class="row">
                <input ref="personName" v-model="newPerson" required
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
            <li v-for="person in listedPeople" :key="person">
                <span>{{ person }}</span>
                <button @click="removePerson(person)" class="btn btn-icon btn-danger" :aria-label="'Remove ' + person" :title="'Remove ' + person">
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
    computed: {
        listedPeople() {
            return this.store.state.people.slice().reverse();
        }
    },
    methods: {
        focusName() {
            this.$nextTick(() => {
                if (this.$refs.personName) {
                    this.$refs.personName.focus();
                }
            });
        },
        addPerson() {
            const name = this.newPerson.trim();
            if (!name) {
                this.personError = 'Enter a name.';
                this.focusName();
                return;
            }
            if (name.length > SplitLimits.MAX_NAME_LENGTH) {
                this.personError = 'Use 50 characters or fewer.';
                this.focusName();
                return;
            }
            if (this.store.state.people.length >= SplitLimits.MAX_PEOPLE) {
                this.personError = 'This event can have up to 15 people.';
                this.focusName();
                return;
            }
            if (this.store.state.people.includes(name)) {
                this.personError = 'That person is already in this event.';
                this.focusName();
                return;
            }
            const error = this.store.addPerson(name);
            if (error) {
                this.personError = error;
                this.focusName();
                return;
            }
            this.personError = '';
            this.newPerson = '';
            this.focusName();
        },
        removePerson(person) {
            const index = this.store.state.people.indexOf(person);
            if (index >= 0) {
                this.store.removePerson(index);
            }
        }
    }
});
