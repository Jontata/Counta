const admin = {
    token: sessionStorage.getItem('admin_token') || null,
    currency: '€',
    currencyPosition: 'left',

    formatPrice(amount) {
        const s = amount.toFixed(2);
        return this.currencyPosition === 'right' ? `${s}${this.currency}` : `${this.currency}${s}`;
    },

    // ─── Helpers ─────────────────────────────────────────────────

    async request(method, url, body) {
        const opts = {
            method,
            headers: {},
        };
        if (this.token) opts.headers['Authorization'] = `Bearer ${this.token}`;
        if (body !== undefined) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(body);
        }
        const res = await fetch(url, opts);
        if (res.status === 401) {
            this.logout();
            throw new Error('Session expired');
        }
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            const detail = err.detail;
            const message = typeof detail === 'string'
                ? detail
                : (Array.isArray(detail) ? detail.map(d => d.msg).join(', ') : `HTTP ${res.status}`);
            throw new Error(message);
        }
        return res.json();
    },

    DEFAULT_AVATAR: 'data:image/svg+xml,' + encodeURIComponent('<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><rect width="100" height="100" fill="#b9c9e8"/><circle cx="50" cy="38" r="18" fill="rgba(255,255,255,0.55)"/><path d="M50 60c-20 0-34 12-34 26v14h68V86c0-14-14-26-34-26z" fill="rgba(255,255,255,0.55)"/></svg>'),

    imgSrc(path) {
        if (!path || !path.startsWith('uploads/')) return this.DEFAULT_AVATAR;
        return '/' + path;
    },

    toast(msg, type = 'success') {
        const el = document.getElementById('admin-toast');
        el.textContent = msg;
        el.className = `admin-toast ${type}`;
        el.classList.remove('hidden');
        clearTimeout(this._toastTimer);
        this._toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
    },

    formatDate(ts) {
        if (!ts) return '-';
        return new Date(ts).toLocaleString('en-GB', {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit',
        });
    },

    // ─── Boot ─────────────────────────────────────────────────────

    async init() {
        const settings = await fetch('/api/settings').then(r => r.json()).catch(() => ({}));
        this.currency = settings.currency || '€';
        this.currencyPosition = settings.currency_position || 'left';

        const status = await fetch('/api/admin/status').then(r => r.json()).catch(() => ({ configured: false }));

        if (!status.configured) {
            document.getElementById('setup-form').classList.remove('hidden');
        } else if (this.token) {
            // Validate existing token
            try {
                await this.request('GET', '/api/admin/current-counts');
                this.showPanel();
                return;
            } catch {
                this.token = null;
                sessionStorage.removeItem('admin_token');
            }
            document.getElementById('login-form').classList.remove('hidden');
        } else {
            document.getElementById('login-form').classList.remove('hidden');
        }
    },

    showPanel() {
        document.getElementById('login-screen').classList.add('hidden');
        document.getElementById('admin-panel').classList.remove('hidden');
        this.showTab('counts');
    },

    // ─── Auth ─────────────────────────────────────────────────────

    async setupPassword() {
        const p1 = document.getElementById('setup-password').value;
        const p2 = document.getElementById('setup-password2').value;
        if (!p1) { this.toast('Please enter a password', 'error'); return; }
        if (p1 !== p2) { this.toast('Passwords do not match', 'error'); return; }
        try {
            await fetch('/api/admin/setup', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: p1 }),
            }).then(r => r.json());
            // Now login
            await this._doLogin(p1);
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async login() {
        const password = document.getElementById('login-password').value;
        if (!password) return;
        document.getElementById('login-error').classList.add('hidden');
        try {
            await this._doLogin(password);
        } catch {
            document.getElementById('login-error').classList.remove('hidden');
        }
    },

    async _doLogin(password) {
        const res = await fetch('/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password }),
        });
        if (!res.ok) throw new Error('Login failed');
        const { token } = await res.json();
        this.token = token;
        sessionStorage.setItem('admin_token', token);
        this.showPanel();
    },

    logout() {
        this.token = null;
        sessionStorage.removeItem('admin_token');
        window.location.reload();
    },

    // ─── Tabs ──────────────────────────────────────────────────────

    showTab(name) {
        document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
        document.querySelectorAll('.nav-tab').forEach(el =>
            el.classList.toggle('active', el.dataset.tab === name)
        );
        document.getElementById(`tab-${name}`).classList.remove('hidden');

        if (name === 'counts') this.loadCounts();
        if (name === 'items') this.loadItems();
        if (name === 'people') this.loadPeople();
        if (name === 'history') this.loadHistory();
        if (name === 'settings') this.loadSettingsTab();
    },

    // ─── Counts tab ───────────────────────────────────────────────

    async loadCounts() {
        const wrap = document.getElementById('counts-table-wrap');
        wrap.innerHTML = '<p class="loading">Loading...</p>';
        try {
            const data = await this.request('GET', '/api/admin/current-counts');
            this.renderCountsTable(data, wrap);
        } catch (err) {
            wrap.innerHTML = `<p class="loading" style="color:#dc2626">${err.message}</p>`;
        }
    },

    renderCountsTable(data, wrap) {
        const { period_start, items, people } = data;

        // Period banner
        const periodEl = document.getElementById('counts-period');
        periodEl.textContent = period_start
            ? `Period: since ${this.formatDate(period_start)}`
            : 'Period: all time (no reset yet)';

        if (!people.length) {
            wrap.innerHTML = '<p class="loading">No data</p>';
            return;
        }

        const thead = `
            <thead>
                <tr>
                    <th>Person</th>
                    ${items.map(i => `<th class="td-num">${i.icon} ${i.name}</th>`).join('')}
                    <th class="td-num">Total</th>
                    <th class="td-num">Value (${this.currency})</th>
                </tr>
            </thead>`;

        // Cache for adjust modal
        this._countsData = data;

        const tbody = people.map(p => {
            const cells = items.map(item => {
                const c = p.breakdown[item.name]?.count || 0;
                return `<td class="td-num td-editable ${c === 0 ? 'td-zero' : ''}"
                            onclick="admin.openAdjustModal(${p.id}, ${item.id}, '${p.name}', '${item.icon} ${item.name}', ${c})"
                            title="Click to adjust">${c || '-'}</td>`;
            }).join('');
            return `
                <tr>
                    <td>
                        <div class="td-avatar">
                            <img src="${this.imgSrc(p.image_path)}" alt="${p.name}">
                            <span>${p.name}${p.nickname ? `<span class="nickname-badge">${p.nickname}</span>` : ''}${!p.active ? `<span class="nickname-badge" style="background:var(--danger);color:#fff">Inactive</span>` : ''}</span>
                        </div>
                    </td>
                    ${cells}
                    <td class="td-num td-total">${p.total || '-'}</td>
                    <td class="td-num td-value">${p.total_value > 0 ? this.formatPrice(p.total_value) : '-'}</td>
                </tr>`;
        }).join('');

        wrap.innerHTML = `<table>${thead}<tbody>${tbody}</tbody></table>`;
    },

    exportCSV() {
        window.open(`/api/admin/export?token=${encodeURIComponent(this.token)}`, '_blank');
    },

    // ─── Reset modal ──────────────────────────────────────────────

    showResetModal() {
        document.getElementById('reset-note').value = '';
        document.getElementById('reset-modal').classList.remove('hidden');
    },

    closeResetModal(e) {
        if (!e || e.target === e.currentTarget) {
            document.getElementById('reset-modal').classList.add('hidden');
        }
    },

    async confirmReset() {
        const note = document.getElementById('reset-note').value;
        try {
            const result = await this.request('POST', '/api/admin/reset', { note });
            this.closeResetModal();
            this.toast(`Reset complete - ${result.snapshot_rows} rows archived`);
            this.loadCounts();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ─── Export - attach token via fetch and download ────────────

    async downloadCurrentExport() {
        try {
            const res = await fetch('/api/admin/export', {
                headers: { Authorization: `Bearer ${this.token}` },
            });
            if (!res.ok) throw new Error('Export failed');
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `counta-export-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ─── People tab ───────────────────────────────────────────────

    async loadPeople() {
        const grid = document.getElementById('people-grid');
        grid.innerHTML = '<p class="loading">Loading...</p>';
        try {
            const people = await this.request('GET', '/api/admin/people');
            if (!people.length) {
                grid.innerHTML = '<p class="loading">No people</p>';
                return;
            }
            grid.innerHTML = people.map(p => `
                <div class="person-card-admin">
                    <img src="${this.imgSrc(p.image_path)}" alt="${p.name}">
                    <div class="pca-name">${p.name}${p.user_id ? ` (${p.user_id})` : ''}</div>
                    <div class="pca-nick">${p.nickname || '-'}</div>
                    ${!p.active ? '<div class="pca-inactive">Inactive</div>' : ''}
                    ${p.is_guest ? '<div class="pca-guest">Guest</div>' : ''}
                    <div class="pca-actions">
                        <button class="btn btn-outline btn-sm" onclick="admin.editPerson(${p.id})">Edit</button>
                        ${p.active
                            ? `<button class="btn btn-outline btn-sm" onclick="admin.toggleActive(${p.id}, 0)">Deactivate</button>`
                            : `<button class="btn btn-outline btn-sm" onclick="admin.toggleActive(${p.id}, 1)">Activate</button>`
                        }
                    </div>
                </div>
            `).join('');
            this._peopleCache = people;
        } catch (err) {
            grid.innerHTML = `<p class="loading" style="color:#dc2626">${err.message}</p>`;
        }
    },

    showAddPersonModal() {
        document.getElementById('person-modal-title').textContent = 'Add person';
        document.getElementById('person-modal-id').value = '';
        document.getElementById('person-modal-name').value = '';
        document.getElementById('person-modal-nickname').value = '';
        document.getElementById('person-modal-user-id').value = '';
        document.getElementById('person-modal-phone').value = '';
        document.getElementById('person-modal-img').src = this.imgSrc(null);
        document.getElementById('person-modal-is-guest').checked = false;
        document.getElementById('person-modal-item-sounds').innerHTML = '<p style="font-size:13px;color:var(--text-muted)">Save the person first to add sounds.</p>';
        document.getElementById('person-modal').classList.remove('hidden');
    },

    async editPerson(id) {
        const p = this._peopleCache?.find(x => x.id === id);
        if (!p) return;
        document.getElementById('person-modal-title').textContent = 'Edit person';
        document.getElementById('person-modal-id').value = id;
        document.getElementById('person-modal-name').value = p.name;
        document.getElementById('person-modal-nickname').value = p.nickname || '';
        document.getElementById('person-modal-user-id').value = p.user_id || '';
        document.getElementById('person-modal-phone').value = p.phone || '';
        document.getElementById('person-modal-is-guest').checked = !!p.is_guest;
        document.getElementById('person-modal-img').src = this.imgSrc(p.image_path);
        document.getElementById('person-modal').classList.remove('hidden');
        await this.loadPersonItemSounds(id);
    },

    async loadPersonItemSounds(personId) {
        const container = document.getElementById('person-modal-item-sounds');
        container.innerHTML = '<p style="font-size:13px;color:var(--text-muted)">Loading...</p>';
        try {
            const [items, sounds] = await Promise.all([
                this.request('GET', '/api/items'),
                this.request('GET', `/api/people/${personId}/item-sounds`),
            ]);
            this._personItemSounds = sounds;
            container.innerHTML = items.map(item => {
                const soundPath = sounds[String(item.id)];
                const filename = soundPath ? soundPath.split('/').pop() : null;
                return `
                    <div class="item-sound-row" id="item-sound-row-${item.id}">
                        <span class="item-sound-label">${item.icon} ${item.name}</span>
                        <span class="item-sound-filename">${filename || 'No sound'}</span>
                        <button class="btn btn-outline btn-sm${soundPath ? '' : ' hidden'}"
                                id="item-sound-play-${item.id}"
                                onclick="admin.playPersonItemSound(${item.id})">&#9654; Play</button>
                        <label class="btn btn-outline btn-sm photo-upload-label">
                            Upload
                            <input type="file" accept="audio/*" hidden
                                onchange="admin.uploadPersonItemSound(${personId}, ${item.id}, this)">
                        </label>
                        <button class="btn btn-danger btn-sm${soundPath ? '' : ' hidden'}"
                                id="item-sound-delete-${item.id}"
                                onclick="admin.deletePersonItemSound(${personId}, ${item.id})">Delete</button>
                    </div>`;
            }).join('');
        } catch (err) {
            container.innerHTML = `<p style="font-size:13px;color:#dc2626">${err.message}</p>`;
        }
    },

    async uploadPersonItemSound(personId, itemId, input) {
        const file = input.files[0];
        if (!file) return;
        const form = new FormData();
        form.append('file', file);
        try {
            const res = await fetch(`/api/people/${personId}/item-sounds/${itemId}`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.token}` },
                body: form,
            });
            if (!res.ok) throw new Error('Upload failed');
            const { sound_path } = await res.json();
            const row = document.getElementById(`item-sound-row-${itemId}`);
            row.querySelector('.item-sound-filename').textContent = sound_path.split('/').pop();
            document.getElementById(`item-sound-delete-${itemId}`).classList.remove('hidden');
            document.getElementById(`item-sound-play-${itemId}`).classList.remove('hidden');
            this._personItemSounds[String(itemId)] = sound_path;
            this.toast('Sound updated ✓');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async deletePersonItemSound(personId, itemId) {
        try {
            await this.request('DELETE', `/api/people/${personId}/item-sounds/${itemId}`);
            const row = document.getElementById(`item-sound-row-${itemId}`);
            row.querySelector('.item-sound-filename').textContent = 'No sound';
            document.getElementById(`item-sound-delete-${itemId}`).classList.add('hidden');
            document.getElementById(`item-sound-play-${itemId}`).classList.add('hidden');
            delete this._personItemSounds[String(itemId)];
            this.toast('Sound deleted ✓');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    playPersonItemSound(itemId) {
        const path = this._personItemSounds?.[String(itemId)];
        if (!path) return;
        const audio = new Audio('/' + path + '?t=' + Date.now());
        audio.play().catch(() => this.toast('Could not play sound', 'error'));
    },

    closePersonModal(e) {
        if (!e || e.target === e.currentTarget) {
            document.getElementById('person-modal').classList.add('hidden');
        }
    },

    async savePersonModal() {
        const id = document.getElementById('person-modal-id').value;
        const name = document.getElementById('person-modal-name').value.trim();
        const nickname = document.getElementById('person-modal-nickname').value.trim();
        const userId = document.getElementById('person-modal-user-id').value.trim() || null;
        const phone = document.getElementById('person-modal-phone').value.trim() || null;
        const is_guest = document.getElementById('person-modal-is-guest').checked ? 1 : 0;
        if (!name) { this.toast('Name is required', 'error'); return; }

        try {
            if (id) {
                await this.request('PUT', `/api/people/${id}`, { name, nickname: nickname || null, user_id: userId, phone, is_guest });
            } else {
                await this.request('POST', '/api/people', { name });
                // Set nickname/user_id/phone/is_guest after creation if provided
                const people = await this.request('GET', '/api/admin/people');
                const newest = people.at(-1);
                if (newest && (nickname || userId || phone || is_guest)) {
                    await this.request('PUT', `/api/people/${newest.id}`, { nickname: nickname || null, user_id: userId, phone, is_guest });
                }
            }
            this.closePersonModal();
            this.toast('Saved ✓');
            this.loadPeople();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async uploadPersonPhoto() {
        const id = document.getElementById('person-modal-id').value;
        if (!id) { this.toast('Save the person first', 'error'); return; }
        const file = document.getElementById('person-modal-file').files[0];
        if (!file) return;

        const form = new FormData();
        form.append('file', file);
        try {
            const res = await fetch(`/api/people/${id}/image`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.token}` },
                body: form,
            });
            if (!res.ok) throw new Error('Upload failed');
            const { image_path } = await res.json();
            document.getElementById('person-modal-img').src = this.imgSrc(image_path) + '?t=' + Date.now();
            this.toast('Photo updated ✓');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async toggleActive(id, active) {
        try {
            await this.request('PUT', `/api/people/${id}`, { active });
            this.loadPeople();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ─── History tab ──────────────────────────────────────────────

    async loadHistory() {
        const list = document.getElementById('history-list');
        list.innerHTML = '<p class="loading">Loading...</p>';
        try {
            const history = await this.request('GET', '/api/admin/billing-history');
            if (!history.length) {
                list.innerHTML = '<p class="loading">No resets yet</p>';
                return;
            }
            list.innerHTML = history.map(h => `
                <div class="history-card">
                    <div class="history-icon">🗂</div>
                    <div class="history-info">
                        <div class="history-date">${this.formatDate(h.reset_at)}</div>
                        <div class="history-note">${h.note || 'No note'}</div>
                    </div>
                    <button class="btn btn-outline btn-sm" onclick="admin.downloadSnapshot(${h.id}, '${h.reset_at.slice(0, 10)}')">
                        ⬇ CSV
                    </button>
                </div>
            `).join('');
        } catch (err) {
            list.innerHTML = `<p class="loading" style="color:#dc2626">${err.message}</p>`;
        }
    },

    async downloadSnapshot(id, dateStr) {
        try {
            const res = await fetch(`/api/admin/billing-history/${id}/export`, {
                headers: { Authorization: `Bearer ${this.token}` },
            });
            if (!res.ok) throw new Error('Download failed');
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `billing-${dateStr}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ─── Settings tab ─────────────────────────────────────────────

    async loadSettingsTab() {
        try {
            const settings = await fetch('/api/settings').then(r => r.json());
            const path = settings.default_avatar_path;
            const preview = document.getElementById('default-avatar-preview');
            const deleteBtn = document.getElementById('delete-default-avatar-btn');
            if (path) {
                preview.src = '/' + path + '?t=' + Date.now();
                preview.style.display = 'block';
                deleteBtn.style.display = '';
            } else {
                preview.style.display = 'none';
                deleteBtn.style.display = 'none';
            }
        } catch {}
    },

    async uploadDefaultAvatar(input) {
        const file = input.files[0];
        if (!file) return;
        const form = new FormData();
        form.append('file', file);
        try {
            const res = await fetch('/api/admin/settings/default-avatar', {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.token}` },
                body: form,
            });
            if (!res.ok) throw new Error('Upload failed');
            const { avatar_path } = await res.json();
            const preview = document.getElementById('default-avatar-preview');
            preview.src = '/' + avatar_path + '?t=' + Date.now();
            preview.style.display = 'block';
            document.getElementById('delete-default-avatar-btn').style.display = '';
            this.toast('Default avatar updated ✓');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async deleteDefaultAvatar() {
        try {
            await this.request('DELETE', '/api/admin/settings/default-avatar');
            document.getElementById('default-avatar-preview').style.display = 'none';
            document.getElementById('delete-default-avatar-btn').style.display = 'none';
            this.toast('Default avatar removed');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async changePassword() {
        const p1 = document.getElementById('new-admin-password').value;
        const p2 = document.getElementById('new-admin-password2').value;
        if (!p1) { this.toast('Please enter a new password', 'error'); return; }
        if (p1 !== p2) { this.toast('Passwords do not match', 'error'); return; }
        try {
            await this.request('PUT', '/api/admin/password', { password: p1 });
            document.getElementById('new-admin-password').value = '';
            document.getElementById('new-admin-password2').value = '';
            this.toast('Password changed - please log in again');
            setTimeout(() => this.logout(), 2000);
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ─── Count adjustment ─────────────────────────────────────────

    openAdjustModal(personId, itemId, personName, itemLabel, current) {
        document.getElementById('adjust-person-id').value = personId;
        document.getElementById('adjust-item-id').value = itemId;
        document.getElementById('adjust-current').value = current;
        document.getElementById('adjust-description').textContent =
            `${personName} - ${itemLabel}`;
        const input = document.getElementById('adjust-new-total');
        input.value = current;
        document.getElementById('adjust-preview').textContent =
            current > 0 ? `Current count: ${current}` : 'None recorded yet';
        input.oninput = () => {
            const delta = parseInt(input.value || 0) - current;
            const sign = delta > 0 ? '+' : '';
            document.getElementById('adjust-preview').textContent =
                delta === 0 ? 'No change' : `Change: ${sign}${delta}`;
        };
        document.getElementById('adjust-modal').classList.remove('hidden');
        input.focus();
        input.select();
    },

    closeAdjustModal(e) {
        if (!e || e.target === e.currentTarget) {
            document.getElementById('adjust-modal').classList.add('hidden');
        }
    },

    async confirmAdjust() {
        const personId = parseInt(document.getElementById('adjust-person-id').value);
        const itemId = parseInt(document.getElementById('adjust-item-id').value);
        const newTotal = parseInt(document.getElementById('adjust-new-total').value);
        if (isNaN(newTotal) || newTotal < 0) {
            this.toast('Invalid count', 'error');
            return;
        }
        try {
            const result = await this.request('POST', '/api/admin/adjust', {
                person_id: personId,
                item_id: itemId,
                new_total: newTotal,
            });
            this.closeAdjustModal();
            const msg = result.delta === 0
                ? 'No change'
                : `Adjusted by ${result.delta > 0 ? '+' : ''}${result.delta} → ${newTotal}`;
            this.toast(msg);
            this.loadCounts();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    // ─── Items tab ────────────────────────────────────────────────

    async loadItems() {
        const wrap = document.getElementById('items-table-wrap');
        wrap.innerHTML = '<p class="loading">Loading...</p>';
        try {
            const items = await this.request('GET', '/api/admin/items');
            this._itemsCache = items;
            if (!items.length) {
                wrap.innerHTML = '<p class="loading">No items</p>';
                return;
            }
            const rows = items.map(item => `
                <tr>
                    <td style="width:56px">
                        ${item.icon_path
                            ? `<img src="/${item.icon_path}" style="width:40px;height:40px;object-fit:contain;border-radius:6px">`
                            : `<span style="font-size:24px">${item.icon}</span>`}
                    </td>
                    <td style="font-weight:600">${item.name}</td>
                    <td class="td-num">${item.price > 0 ? this.formatPrice(item.price) : '-'}</td>
                    <td>
                        <button class="item-active-btn ${item.active ? 'on' : ''}"
                                title="${item.active ? 'Active - click to deactivate' : 'Inactive - click to activate'}"
                                onclick="admin.toggleItemActive(${item.id}, ${item.active ? 0 : 1})">
                            ${item.active
                                ? `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3,9 7,13 15,5"/></svg>`
                                : `<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="4" y1="9" x2="14" y2="9"/></svg>`
                            }
                        </button>
                    </td>
                    <td>
                        <div style="display:flex;gap:8px">
                            <button class="btn btn-outline btn-sm" onclick="admin.editItem(${item.id})">Edit</button>
                            <button class="btn btn-danger btn-sm" onclick="admin.deleteItem(${item.id}, '${item.name.replace(/'/g, "\\'")}')">Delete</button>
                        </div>
                    </td>
                </tr>
            `).join('');

            wrap.innerHTML = `
                <table>
                    <thead>
                        <tr>
                            <th>Icon</th>
                            <th>Name</th>
                            <th class="td-num">Price (${this.currency})</th>
                            <th>Active</th>
                            <th></th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            `;
        } catch (err) {
            wrap.innerHTML = `<p class="loading" style="color:#dc2626">${err.message}</p>`;
        }
    },

    showAddItemModal() {
        document.getElementById('item-modal-title').textContent = 'Add item';
        document.getElementById('item-modal-id').value = '';
        document.getElementById('item-modal-icon').value = '';
        document.getElementById('item-modal-name').value = '';
        document.getElementById('item-modal-price').value = '';
        document.getElementById('item-modal-price-label').textContent = `Price (${this.currency})`;
        document.getElementById('item-modal-icon-img').src = '/static/assets/item-placeholder.svg';
        document.getElementById('item-modal-sound-status').textContent = 'No sound';
        document.getElementById('item-modal-sound-play').classList.add('hidden');
        this._editItemSoundPath = null;
        document.getElementById('item-modal').classList.remove('hidden');
    },

    editItem(id) {
        const item = this._itemsCache?.find(x => x.id === id);
        if (!item) return;
        document.getElementById('item-modal-title').textContent = 'Edit item';
        document.getElementById('item-modal-id').value = id;
        document.getElementById('item-modal-icon').value = item.icon;
        document.getElementById('item-modal-name').value = item.name;
        document.getElementById('item-modal-price').value = item.price;
        document.getElementById('item-modal-icon-img').src = item.icon_path
            ? '/' + item.icon_path + '?t=' + Date.now()
            : '/static/assets/item-placeholder.svg';
        document.getElementById('item-modal-sound-status').textContent = item.sound_path
            ? '🔊 Sound attached'
            : 'No sound';
        this._editItemSoundPath = item.sound_path || null;
        const playBtn = document.getElementById('item-modal-sound-play');
        if (item.sound_path) {
            playBtn.classList.remove('hidden');
        } else {
            playBtn.classList.add('hidden');
        }
        document.getElementById('item-modal').classList.remove('hidden');
    },

    closeItemModal(e) {
        if (!e || e.target === e.currentTarget) {
            document.getElementById('item-modal').classList.add('hidden');
        }
    },

    async saveItemModal() {
        const id = document.getElementById('item-modal-id').value;
        const name = document.getElementById('item-modal-name').value.trim();
        const icon = document.getElementById('item-modal-icon').value.trim() || '🥤';
        const price = parseFloat(document.getElementById('item-modal-price').value) || 0;
        if (!name) { this.toast('Name is required', 'error'); return; }
        try {
            if (id) {
                await this.request('PUT', `/api/items/${id}`, { name, icon, price });
            } else {
                await this.request('POST', '/api/items', { name, icon, price });
            }
            this.closeItemModal();
            this.toast('Saved ✓');
            this.loadItems();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async uploadItemIcon() {
        const id = document.getElementById('item-modal-id').value;
        if (!id) { this.toast('Save the item first', 'error'); return; }
        const file = document.getElementById('item-modal-icon-file').files[0];
        if (!file) return;
        const form = new FormData();
        form.append('file', file);
        try {
            const res = await fetch(`/api/items/${id}/icon`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.token}` },
                body: form,
            });
            if (!res.ok) throw new Error('Upload failed');
            const { icon_path } = await res.json();
            document.getElementById('item-modal-icon-img').src = '/' + icon_path + '?t=' + Date.now();
            this.toast('Icon updated ✓');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async uploadItemSound() {
        const id = document.getElementById('item-modal-id').value;
        if (!id) { this.toast('Save the item first', 'error'); return; }
        const file = document.getElementById('item-modal-sound-file').files[0];
        if (!file) return;
        const form = new FormData();
        form.append('file', file);
        try {
            const res = await fetch(`/api/items/${id}/sound`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${this.token}` },
                body: form,
            });
            if (!res.ok) throw new Error('Upload failed');
            const { sound_path } = await res.json();
            this._editItemSoundPath = sound_path;
            document.getElementById('item-modal-sound-status').textContent = '🔊 Sound attached';
            document.getElementById('item-modal-sound-play').classList.remove('hidden');
            this.toast('Sound effect updated ✓');
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    playItemSound() {
        if (!this._editItemSoundPath) return;
        const audio = new Audio('/' + this._editItemSoundPath + '?t=' + Date.now());
        audio.play().catch(() => this.toast('Could not play sound', 'error'));
    },

    async deleteItem(id, name) {
        if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
        try {
            await this.request('DELETE', `/api/items/${id}`);
            this.toast('Item deleted');
            this.loadItems();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },

    async toggleItemActive(id, active) {
        try {
            if (active === 0) {
                await this.request('DELETE', `/api/items/${id}`);
            } else {
                await this.request('PUT', `/api/items/${id}`, { active: 1 });
            }
            this.loadItems();
        } catch (err) {
            this.toast(err.message, 'error');
        }
    },
};

// Override exportCSV to use authenticated download
admin.exportCSV = function () {
    admin.downloadCurrentExport();
};

document.addEventListener('DOMContentLoaded', () => admin.init());
