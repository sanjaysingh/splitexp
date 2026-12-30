new Vue({
    el: '#app',
    data: {
        tabs: ['People', 'Expenses', 'Settlements'],
        store,
        newSplitName: '',
        createError: '',
        copyError: '',
        jsonCopyError: '',
        importError: '',
        copied: false,
        jsonCopied: false,
        copyTimer: null,
        jsonCopyTimer: null,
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
        exportEvent() {
            this.importError = '';
            const blob = new Blob([this.store.exportJsonText()], {
                type: 'application/json'
            });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = this.store.exportFileName();
            link.click();
            URL.revokeObjectURL(url);
        },
        chooseImport() {
            this.importError = '';
            this.copyError = '';
            this.jsonCopyError = '';
            this.$refs.importFile.click();
        },
        async importEvent(event) {
            const file = event.target.files && event.target.files[0];
            event.target.value = '';
            this.importError = '';
            if (!file) {
                return;
            }
            if (file.size > 8192) {
                this.importError = 'That file is too large to import.';
                return;
            }
            let parsed;
            try {
                parsed = JSON.parse(await file.text());
            } catch (error) {
                this.importError = 'That file is not valid JSON.';
                return;
            }
            const replacing = this.store.state.people.length || this.store.state.expenses.length;
            if (replacing && !window.confirm('Replace the people and expenses in this event?')) {
                return;
            }
            this.importError = await this.store.importData(parsed);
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
        },
        async copyEventJson() {
            this.jsonCopyError = '';
            try {
                await navigator.clipboard.writeText(this.store.exportJsonText());
                this.jsonCopied = true;
                if (this.jsonCopyTimer) {
                    clearTimeout(this.jsonCopyTimer);
                }
                this.jsonCopyTimer = setTimeout(() => {
                    this.jsonCopied = false;
                    this.jsonCopyTimer = null;
                }, 2000);
            } catch (error) {
                this.jsonCopyError = 'Could not copy event JSON to the clipboard.';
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
