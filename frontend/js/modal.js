const modal = {
    _items: [],
    _person: null,
    _idleTimer: null,
    _purchaseTimer: null,

    async open(person, items) {
        this._items = items;
        this._person = person;
        const overlay = document.getElementById('add-modal');
        document.getElementById('modal-avatar').src = grid.avatarSrc(person.image_path);
        document.getElementById('modal-name').textContent = person.nickname || person.name;

        // Render instantly with local counts (includes pending events)
        let counts = await localDb.getPersonItemCounts(person.id);
        counts = Object.fromEntries(Object.entries(counts).map(([k, v]) => [String(k), v]));
        this._renderItems(items, counts, person);
        overlay.classList.remove('hidden');
        this._startIdleTimer();

        // Background: merge server counts with pending local deltas
        api.get(`/api/people/${person.id}/counts`).then(async (serverCounts) => {
            const pending = await localDb.getPendingPersonItemCounts(person.id);
            const merged = {};
            // Start with server counts (includes all devices)
            for (const [k, v] of Object.entries(serverCounts)) {
                merged[String(k)] = v;
            }
            // Layer on pending local events not yet synced to server
            for (const [k, v] of Object.entries(pending)) {
                merged[String(k)] = (merged[String(k)] || 0) + v;
            }
            // Only update DOM if modal is still open for this person
            if (this._person?.id === person.id && !overlay.classList.contains('hidden')) {
                this._updateCounts(items, merged);
            }
        }).catch(() => {}); // Offline - local counts are good enough
    },

    _renderItems(items, counts, person) {
        const container = document.getElementById('modal-items');
        container.innerHTML = items.map(item => {
            const iconHtml = item.icon_path
                ? `<img class="item-icon-img" src="/${item.icon_path}" alt="${item.name}">`
                : `<span class="item-icon">${item.icon}</span>`;
            const count = counts[String(item.id)] || 0;
            return `
                <button class="item-btn" onclick="modal.addItem(${person.id}, ${item.id}, '${item.name}')">
                    ${iconHtml}
                    <div class="item-btn-info">
                        <span class="item-name">${item.name}</span>
                        ${item.price > 0 ? `<span class="item-price">${app.state.currencyPosition === 'right' ? `${item.price}${app.state.currency || '€'}` : `${app.state.currency || '€'}${item.price}`}</span>` : ''}
                    </div>
                    <span class="item-count${count > 0 ? '' : ' hidden'}" data-item-id="${item.id}">${count}</span>
                </button>`;
        }).join('');
    },

    _updateCounts(items, counts) {
        for (const item of items) {
            const el = document.querySelector(`.item-count[data-item-id="${item.id}"]`);
            if (!el) continue;
            const count = counts[String(item.id)] || 0;
            el.textContent = count;
            el.classList.toggle('hidden', count <= 0);
        }
    },

    close() {
        this._clearTimers();
        document.getElementById('add-modal').classList.add('hidden');
    },

    closeOnOverlay(e) {
        if (e.target === e.currentTarget) this.close();
    },

    _startIdleTimer() {
        this._clearTimers();
        this._idleTimer = setTimeout(() => this.close(), 20000);
    },

    _startPurchaseTimer() {
        this._clearTimers();
        this._purchaseTimer = setTimeout(() => this.close(), 3000);
    },

    _clearTimers() {
        if (this._idleTimer) { clearTimeout(this._idleTimer); this._idleTimer = null; }
        if (this._purchaseTimer) { clearTimeout(this._purchaseTimer); this._purchaseTimer = null; }
    },

    openAvatarLightbox() {
        const src = document.getElementById('modal-avatar').src;
        document.getElementById('avatar-lightbox-img').src = src;
        document.getElementById('avatar-lightbox').classList.remove('hidden');
    },

    closeAvatarLightbox() {
        document.getElementById('avatar-lightbox').classList.add('hidden');
    },

    async addItem(personId, itemId, label) {
        const item = this._items.find(i => i.id === itemId);
        const soundPath = this._person?.item_sounds?.[String(itemId)] || item?.sound_path;
        if (soundPath) {
            new Audio('/' + soundPath).play().catch(() => {});
        }
        try {
            await localDb.addDrinkEvent(personId, itemId);
            // Update count badge in-place and keep modal open
            const countEl = document.querySelector(`.item-count[data-item-id="${itemId}"]`);
            if (countEl) {
                const newCount = (parseInt(countEl.textContent) || 0) + 1;
                countEl.textContent = newCount;
                countEl.classList.remove('hidden');
            }
            this._startPurchaseTimer();
            toast.show(`${label} added ✓`);
            syncManager.triggerAfterWrite();
        } catch (err) {
            toast.show('Failed to add item', true);
        }
    }
};
