const settingsView = {
    async render() {
        const container = document.getElementById('main-content');
        const isDark = theme.isDark();
        const showGuests = localStorage.getItem('show_guests') === '1';
        container.innerHTML = `
            <div class="settings">
                <h1>⚙️ Settings</h1>

                <div class="settings-section">
                    <h2>Display</h2>
                    <button class="settings-btn" onclick="settingsView.toggleGuests()">
                        ${showGuests ? 'Hide guests' : 'Show guests'}
                    </button>
                    <button class="settings-btn" onclick="settingsView.toggleTheme()">
                        ${isDark ? 'Switch to light theme' : 'Switch to dark theme'}
                    </button>
                </div>

                <div class="settings-section">
                    <h2>Guests</h2>
                    <button class="settings-btn" onclick="settingsView.openGuestModal()">
                        Create guest profile
                    </button>
                </div>

                <div class="settings-section">
                    <h2>Corrections</h2>
                    <button class="settings-btn danger" onclick="settingsView.enableRemoval()">
                        🗑 Remove an item
                    </button>
                    <p class="settings-hint">Activates removal mode to remove exactly one registration</p>
                </div>

                <div class="settings-section">
                    <h2>Administration</h2>
                    <p class="settings-hint">Items, prices, people and billing are managed in the <strong>admin panel</strong>.</p>
                    <a href="/admin" target="_blank" class="settings-btn" style="display:block;text-align:center;text-decoration:none;margin-top:8px;">
                        Open admin panel ↗
                    </a>
                </div>
            </div>
        `;
    },

    toggleGuests() {
        const current = localStorage.getItem('show_guests') === '1';
        localStorage.setItem('show_guests', current ? '0' : '1');
        grid.render(app.state.people);
        this.render();
    },

    toggleTheme() {
        theme.toggle();
        this.render();
    },

    openGuestModal() {
        // Clear fields
        document.getElementById('guest-name').value = '';
        document.getElementById('guest-phone').value = '';

        // Populate host dropdown with active non-guest people
        const select = document.getElementById('guest-host');
        const hosts = (app.state.people || []).filter(p => p.active && !p.is_guest);
        select.innerHTML = '<option value="">No host</option>' +
            hosts.map(p => `<option value="${p.id}">${p.name}</option>`).join('');

        document.getElementById('guest-modal').classList.remove('hidden');
        setTimeout(() => document.getElementById('guest-name').focus(), 50);
    },

    closeGuestModal(e) {
        if (!e || e.target === e.currentTarget) {
            document.getElementById('guest-modal').classList.add('hidden');
        }
    },

    async submitGuestForm() {
        const name = document.getElementById('guest-name').value.trim();
        const phone = document.getElementById('guest-phone').value.trim();
        const hostVal = document.getElementById('guest-host').value;
        const host_id = hostVal ? parseInt(hostVal) : null;

        if (!name) { toast.show('Name is required', true); return; }
        if (!phone) { toast.show('Phone number is required', true); return; }

        const btn = document.querySelector('.guest-btn-submit');
        btn.disabled = true;
        try {
            const res = await fetch('/api/guests', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, phone, host_id }),
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err.detail || 'Failed to create guest');
            }
            const person = await res.json();
            // Add to local state so grid reflects it immediately if guests are shown
            app.state.people.push(person);
            await localDb.cachePeople(app.state.people);
            document.getElementById('guest-modal').classList.add('hidden');
            toast.show(`${name} created ✓`);
        } catch (err) {
            toast.show(err.message || 'Failed to create guest', true);
        } finally {
            btn.disabled = false;
        }
    },

    enableRemoval() {
        if (confirm('Activate removal mode? You will be able to remove exactly one item.')) {
            app.enableRemovalMode();
            app.navigate('/');
        }
    },
};
