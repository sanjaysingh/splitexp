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
            if (name.length > SplitLimits.MAX_NAME_LENGTH) {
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
        async syncRecent() {
            await this.store.discardMissingRecent();
            this.refreshRecent();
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
    watch: {
        'store.state.id'(id) {
            if (!id) {
                this.refreshRecent();
            }
        }
    },
    created() {
        this.refreshRecent();
        this.store.loadState().then(() => this.syncRecent());
    }
});
