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
            return SplitSettlements.calculateSettlements(store.state.people, store.state.expenses);
        }
    }
});
