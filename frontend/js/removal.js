const removal = {
    _person: null,

    async openForPerson(person) {
        this._person = person;
        const overlay = document.getElementById('removal-modal');
        document.getElementById('removal-avatar').src = grid.avatarSrc(person.image_path);
        document.getElementById('removal-name').textContent = person.name;

        const container = document.getElementById('removal-items');
        container.innerHTML = '<p style="color:var(--text-muted)">Loading...</p>';
        overlay.classList.remove('hidden');

        try {
            // Get local counts first for instant display
            let counts = await localDb.getPersonItemCounts(person.id);
            counts = Object.fromEntries(Object.entries(counts).map(([k, v]) => [String(k), v]));
            const items = app.state.items;
            this._renderItems(items, counts, person);

            // Background: merge server counts with pending local deltas
            api.get(`/api/people/${person.id}/counts`).then(async (serverCounts) => {
                const pending = await localDb.getPendingPersonItemCounts(person.id);
                const merged = {};
                for (const [k, v] of Object.entries(serverCounts)) {
                    merged[String(k)] = v;
                }
                for (const [k, v] of Object.entries(pending)) {
                    merged[String(k)] = (merged[String(k)] || 0) + v;
                }
                if (this._person?.id === person.id && !overlay.classList.contains('hidden')) {
                    this._renderItems(items, merged, person);
                }
            }).catch(() => {});
        } catch (err) {
            container.innerHTML = '<p style="color:var(--removal-red)">Failed to load</p>';
        }
    },

    _renderItems(items, counts, person) {
        const container = document.getElementById('removal-items');
        // Only show items with count > 0
        const owned = items.filter(item => (counts[String(item.id)] || 0) > 0);

        if (owned.length === 0) {
            container.innerHTML = '<p style="color:var(--text-muted)">No items to remove</p>';
            return;
        }

        container.innerHTML = owned.map(item => {
            const count = counts[String(item.id)] || 0;
            const iconHtml = item.icon_path
                ? `<img class="item-icon-img" src="/${item.icon_path}" alt="${item.name}">`
                : `<span class="item-icon">${item.icon}</span>`;
            return `
                <button class="removal-item-btn" onclick="removal.removeItem(${person.id}, ${item.id}, '${item.name}')">
                    ${iconHtml}
                    <div class="item-btn-info">
                        <span class="item-name">${item.name}</span>
                    </div>
                    <span class="removal-count">${count}</span>
                </button>`;
        }).join('');
    },

    close() {
        document.getElementById('removal-modal').classList.add('hidden');
    },

    closeOnOverlay(e) {
        if (e.target === e.currentTarget) this.close();
    },

    async removeItem(personId, itemId, label) {
        try {
            await localDb.addRemovalEvent(personId, itemId, null);
            this.close();
            app.disableRemovalMode();
            toast.show(`${label} removed ✓`);
            syncManager.triggerAfterWrite();
        } catch (err) {
            toast.show('Failed to remove item', true);
        }
    }
};
