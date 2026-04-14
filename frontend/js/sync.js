/**
 * Sync manager: pushes pending local events to the server.
 * Retries on startup, focus, online, and after each new event.
 */
const syncManager = {
    _syncing: false,
    _statusEl: null,

    init() {
        this._statusEl = document.getElementById('sync-status');
        window.addEventListener('online', () => this.run());
        window.addEventListener('focus', () => this.run());
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) this.run();
        });
        // Initial sync
        this.run();
        // Periodic sync every 30s
        setInterval(() => this.run(), 30000);
    },

    async run() {
        if (this._syncing) return;
        if (!navigator.onLine) {
            this.updateStatus();
            return;
        }

        this._syncing = true;
        this.updateStatus('syncing');

        try {
            const pending = await localDb.getPendingEvents();
            if (pending.length === 0) {
                this.updateStatus('synced');
                return;
            }

            let successCount = 0;
            for (const event of pending) {
                try {
                    const res = await fetch('/api/drink-events', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            event_id: event.event_id,
                            person_id: event.person_id,
                            item_id: event.item_id,
                            quantity: event.quantity,
                            action_type: event.action_type,
                            taken_at_client: event.taken_at_client,
                            original_event_id: event.original_event_id || null,
                        }),
                    });

                    if (res.ok || res.status === 409) {
                        // 200 = inserted, 409 = duplicate (already synced) - both are success
                        await localDb.markSynced(event.event_id);
                        successCount++;
                    } else {
                        await localDb.markFailed(event.event_id, `HTTP ${res.status}`);
                    }
                } catch (err) {
                    await localDb.markFailed(event.event_id, err.message);
                    // If network is gone, stop trying
                    if (!navigator.onLine) break;
                }
            }

            const remaining = await localDb.getPendingCount();
            this.updateStatus(remaining === 0 ? 'synced' : 'pending');
        } catch (err) {
            this.updateStatus('error');
        } finally {
            this._syncing = false;
        }
    },

    async updateStatus(forcedStatus) {
        if (!this._statusEl) return;

        const pendingCount = await localDb.getPendingCount();
        const online = navigator.onLine;

        let text, className;

        if (!online) {
            text = pendingCount > 0
                ? `Offline - ${pendingCount} pending`
                : 'Offline';
            className = 'sync-offline';
        } else if (forcedStatus === 'syncing') {
            text = 'Syncing...';
            className = 'sync-syncing';
        } else if (forcedStatus === 'error' || pendingCount > 0) {
            text = `${pendingCount} not synced`;
            className = 'sync-pending';
        } else {
            text = 'Synced';
            className = 'sync-ok';
        }

        this._statusEl.textContent = text;
        this._statusEl.className = 'sync-status ' + className;
    },

    async triggerAfterWrite() {
        await this.updateStatus();
        // Attempt sync in background
        this.run().catch(() => {});
    },
};
