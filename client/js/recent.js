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
    refresh(split) {
        if (!split || !split.id) {
            return;
        }
        this.write(this.read().map(item => {
            if (item.id !== split.id) {
                return item;
            }
            return {
                id: item.id,
                name: split.name || item.name,
                createdAt: split.createdAt || item.createdAt,
                expiresAt: split.expiresAt || item.expiresAt || null
            };
        }));
    },
    forget(id) {
        this.drop([id]);
    },
    drop(ids) {
        const gone = new Set(ids);
        this.write(this.read().filter(item => !gone.has(item.id)));
    },
    href(id) {
        return `/?s=${encodeURIComponent(id)}`;
    },
    expiryLabel(item) {
        if (!item.expiresAt) {
            return 'Expires in 3 months';
        }
        return `Expires ${new Date(item.expiresAt).toLocaleDateString()}`;
    }
};

if (typeof module === 'object' && module.exports) {
    module.exports = recentExpenses;
}
