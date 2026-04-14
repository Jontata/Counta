const app = {
    state: {
        people: [],
        items: [],
        removalMode: false,
        currentView: '/',
    },

    async init() {
        // Init local database
        await localDb.init();

        // Load data (network with local fallback)
        await this.loadData();

        // Init sync manager
        syncManager.init();

        // Register service worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('/sw.js').catch(() => {});
            navigator.serviceWorker.addEventListener('controllerchange', () => {
                window.location.reload();
            });
            navigator.serviceWorker.addEventListener('message', (e) => {
                if (e.data?.type === 'SW_UPDATED') window.location.reload();
            });
        }

        window.addEventListener('hashchange', () => this.route());
        window.addEventListener('online', () => this.onConnectivityChange());
        window.addEventListener('offline', () => this.onConnectivityChange());
        this.route();
    },

    async loadData() {
        try {
            const [people, items, settings] = await Promise.all([
                api.get('/api/people'),
                api.get('/api/items'),
                api.get('/api/settings'),
            ]);
            this.state.people = people;
            this.state.items = items;
            this.state.defaultAvatarPath = settings.default_avatar_path || null;
            this.state.currency = settings.currency || '€';
            this.state.currencyPosition = settings.currency_position || 'left';
            // Cache locally for offline use
            await localDb.cachePeople(people);
            await localDb.cacheItems(items);
            if (settings.last_reset_at) {
                await localDb.setMeta('last_reset_at', settings.last_reset_at);
            }
            await localDb.setMeta('default_avatar_path', settings.default_avatar_path || '');
            await localDb.setMeta('last_ref_sync', new Date().toISOString());
        } catch (err) {
            // Offline: load from local cache
            const cachedPeople = await localDb.getCachedPeople();
            const cachedItems = await localDb.getCachedItems();
            if (cachedPeople.length > 0) {
                this.state.people = cachedPeople;
                this.state.items = cachedItems;
                this.state.defaultAvatarPath = (await localDb.getMeta('default_avatar_path')) || null;
            } else {
                toast.show('No data - connect to network', true);
            }
        }
    },

    onConnectivityChange() {
        syncManager.updateStatus();
        if (navigator.onLine) {
            // Refresh reference data when back online
            this.loadData().then(() => {
                if (this.state.currentView === '/') {
                    grid.render(this.state.people);
                }
            });
        }
    },

    navigate(path) {
        window.location.hash = path;
    },

    route() {
        const hash = window.location.hash.replace('#', '') || '/';
        this.state.currentView = hash;
        this.updateSidebarActive(hash);

        switch (hash) {
            case '/leaderboard':
                leaderboardView.render();
                break;
            case '/settings':
                this.checkPinThenSettings();
                break;
            case '/spin':
                spinView.render();
                break;
            default:
                grid.render(this.state.people);
                break;
        }
    },

    checkPinThenSettings() {
        settingsView.render();
    },

    updateSidebarActive(hash) {
        document.querySelectorAll('.sidebar-btn').forEach((btn, i) => {
            const paths = ['/', '/leaderboard', '/spin', '/settings'];
            btn.classList.toggle('active', paths[i] === hash);
        });
    },

    onPersonTap(personId) {
        const person = this.state.people.find(p => p.id === personId);
        if (!person) return;

        if (this.state.removalMode) {
            removal.openForPerson(person);
        } else {
            modal.open(person, this.state.items);
        }
    },

    enableRemovalMode() {
        this.state.removalMode = true;
        document.getElementById('removal-banner').classList.remove('hidden');
        document.getElementById('app').classList.add('removal-active');
    },

    disableRemovalMode() {
        this.state.removalMode = false;
        document.getElementById('removal-banner').classList.add('hidden');
        document.getElementById('app').classList.remove('removal-active');
    },

    cancelRemoval() {
        this.disableRemovalMode();
        toast.show('Fjernelsestilstand annulleret');
    }
};

// Settings page CSS (inline to keep it simple)
const settingsStyle = document.createElement('style');
settingsStyle.textContent = `
.settings { max-width: 600px; margin: 0 auto; flex: 1; min-height: 0; overflow-y: auto; width: 100%; }
.settings h1 { font-size: 24px; margin-bottom: 20px; text-align: center; }
.settings h2 { font-size: 17px; margin-bottom: 10px; color: var(--text-muted); }
.settings-section { margin-bottom: 24px; padding: 16px; background: var(--bg-card); border-radius: var(--radius); border: 1px solid var(--border); }
.settings-btn { display: block; width: 100%; padding: 14px; background: var(--bg); border: 2px solid var(--border); border-radius: var(--radius); color: var(--text); font-size: 16px; font-weight: 600; cursor: pointer; text-align: center; margin-top: 8px; }
.settings-btn:active { transform: scale(0.97); }
.settings-btn.danger { border-color: var(--removal-red); color: var(--removal-red); }
.settings-hint { font-size: 13px; color: var(--text-muted); margin-top: 6px; }
.settings-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
.settings-list-item { display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: var(--bg); border-radius: 8px; font-size: 15px; }
.settings-list-avatar { width: 32px; height: 32px; border-radius: 50%; object-fit: cover; }
.settings-list-item span:nth-child(2) { flex: 1; }
.settings-sm-btn { background: none; border: none; font-size: 18px; cursor: pointer; padding: 4px 8px; border-radius: 6px; }
.settings-sm-btn:active { background: rgba(255,255,255,0.1); }
.settings-sm-btn.danger { color: var(--removal-red); }
.settings-price { color: var(--text-muted); font-size: 13px; }
.settings-upload-label { font-size: 18px; cursor: pointer; padding: 4px 8px; }
.guest-form-body { display: flex; flex-direction: column; gap: 12px; margin-bottom: 20px; }
.guest-input { width: 100%; padding: 14px 16px; border: 1.5px solid var(--border); border-radius: var(--radius); background: var(--bg); color: var(--text); font-size: 16px; font-family: inherit; outline: none; }
.guest-input:focus { border-color: var(--accent); }
.guest-form-footer { display: flex; gap: 10px; justify-content: flex-end; }
.guest-btn-cancel { padding: 12px 20px; border: 1.5px solid var(--border); border-radius: var(--radius); background: none; color: var(--text-muted); font-size: 15px; font-weight: 600; cursor: pointer; }
.guest-btn-submit { padding: 12px 24px; border: none; border-radius: var(--radius); background: var(--accent); color: #fff; font-size: 15px; font-weight: 700; cursor: pointer; }
.guest-btn-submit:active { opacity: 0.85; }
`;
document.head.appendChild(settingsStyle);

// Boot
document.addEventListener('DOMContentLoaded', () => app.init());
