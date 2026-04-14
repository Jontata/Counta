/**
 * Local IndexedDB layer using Dexie for offline-first storage.
 * Stores drink events locally, caches reference data, manages sync queue.
 */
const localDb = {
    _db: null,

    async init() {
        this._db = new Dexie('AdamTracker');
        this._db.version(1).stores({
            // Drink events (append-only log)
            drink_events: 'event_id, person_id, item_id, sync_status, taken_at_client',
            // Cached reference data from server
            cached_people: 'id, sort_order',
            cached_items: 'id, sort_order',
            // App metadata
            app_metadata: 'key',
        });
        await this._db.open();
    },

    // --- Drink Events ---

    async addDrinkEvent(personId, itemId) {
        const event = {
            event_id: crypto.randomUUID(),
            person_id: personId,
            item_id: itemId,
            quantity: 1,
            action_type: 'add',
            taken_at_client: new Date().toISOString(),
            sync_status: 'pending',
            retry_count: 0,
            last_error: null,
        };
        await this._db.drink_events.add(event);
        return event;
    },

    async addRemovalEvent(personId, itemId, originalEventId) {
        const event = {
            event_id: crypto.randomUUID(),
            person_id: personId,
            item_id: itemId,
            quantity: 1,
            action_type: 'remove',
            original_event_id: originalEventId,
            taken_at_client: new Date().toISOString(),
            sync_status: 'pending',
            retry_count: 0,
            last_error: null,
        };
        await this._db.drink_events.add(event);
        return event;
    },

    async getPendingEvents() {
        return this._db.drink_events
            .where('sync_status')
            .equals('pending')
            .sortBy('taken_at_client');
    },

    async markSynced(eventId) {
        await this._db.drink_events.update(eventId, {
            sync_status: 'synced',
            last_error: null,
        });
    },

    async markFailed(eventId, error) {
        const event = await this._db.drink_events.get(eventId);
        await this._db.drink_events.update(eventId, {
            retry_count: (event?.retry_count || 0) + 1,
            last_error: String(error),
        });
    },

    async getPendingCount() {
        return this._db.drink_events
            .where('sync_status')
            .equals('pending')
            .count();
    },

    async getRecentEventsForPerson(personId, limit = 20) {
        return this._db.drink_events
            .where('person_id')
            .equals(personId)
            .filter(e => e.action_type === 'add' && e.sync_status !== 'failed')
            .reverse()
            .sortBy('taken_at_client')
            .then(events => events.slice(0, limit));
    },

    async getLocalLeaderboard(people, items) {
        const events = await this._db.drink_events.toArray();
        const itemMap = {};
        items.forEach(i => { itemMap[i.id] = i.name; });

        const totals = {};
        const breakdowns = {};
        people.forEach(p => {
            totals[p.id] = 0;
            breakdowns[p.id] = {};
        });

        for (const e of events) {
            const delta = e.action_type === 'add' ? e.quantity : -e.quantity;
            if (totals[e.person_id] !== undefined) {
                totals[e.person_id] += delta;
                const iname = itemMap[e.item_id] || '?';
                breakdowns[e.person_id][iname] = (breakdowns[e.person_id][iname] || 0) + delta;
            }
        }

        return people.map(p => ({
            person_id: p.id,
            name: p.name,
            image_path: p.image_path,
            total: totals[p.id] || 0,
            breakdown: Object.fromEntries(
                Object.entries(breakdowns[p.id] || {}).filter(([, v]) => v > 0)
            ),
        })).sort((a, b) => b.total - a.total);
    },

    async getPersonItemCounts(personId) {
        const resetAt = await this.getMeta('last_reset_at');
        const events = await this._db.drink_events
            .where('person_id').equals(personId).toArray();
        const counts = {};
        for (const e of events) {
            if (resetAt && e.taken_at_client && e.taken_at_client <= resetAt) continue;
            const delta = e.action_type === 'add' ? e.quantity : -e.quantity;
            counts[e.item_id] = (counts[e.item_id] || 0) + delta;
        }
        return counts; // { itemId: netCount, ... }
    },

    async getPendingPersonItemCounts(personId) {
        const events = await this._db.drink_events
            .where('person_id').equals(personId)
            .filter(e => e.sync_status === 'pending')
            .toArray();
        const counts = {};
        for (const e of events) {
            const delta = e.action_type === 'add' ? e.quantity : -e.quantity;
            counts[e.item_id] = (counts[e.item_id] || 0) + delta;
        }
        return counts;
    },

    // --- Cached Reference Data ---

    async cachePeople(people) {
        await this._db.cached_people.clear();
        await this._db.cached_people.bulkAdd(people);
    },

    async cacheItems(items) {
        await this._db.cached_items.clear();
        await this._db.cached_items.bulkAdd(items);
    },

    async getCachedPeople() {
        return this._db.cached_people.orderBy('sort_order').toArray();
    },

    async getCachedItems() {
        return this._db.cached_items.orderBy('sort_order').toArray();
    },

    // --- App Metadata ---

    async setMeta(key, value) {
        await this._db.app_metadata.put({ key, value });
    },

    async getMeta(key) {
        const row = await this._db.app_metadata.get(key);
        return row?.value ?? null;
    },
};
