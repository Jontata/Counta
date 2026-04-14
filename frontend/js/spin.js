const spinView = {
    _players: [],            // { name, profileId? }
    _selectedIds: new Set(), // profile ids currently on the wheel
    _isSpinning: false,
    _angle: 0,
    _animFrame: null,
    _confettiFrame: null,
    _showGuests: false,
    _eliminateWinner: false,

    COLORS: [
        '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4',
        '#FFEAA7', '#C084FC', '#F97316', '#34D399',
        '#FB7185', '#60A5FA', '#FACC15', '#A78BFA',
    ],

    // ─── View lifecycle ──────────────────────────────────

    render() {
        const container = document.getElementById('main-content');
        container.innerHTML = `
            <div class="spin-view">
                <div class="spin-layout">

                    <div class="spin-wheel-col">
                        <div class="spin-canvas-wrap">
                            <canvas id="spin-canvas" width="380" height="380"></canvas>
                            <div class="spin-pointer">◀</div>
                        </div>
                        <button id="spin-btn" class="spin-btn" onclick="spinView.spin()">
                            Spin the wheel!
                        </button>
                    </div>

                    <div class="spin-players-col">
                        <div class="spin-panel-inner">

                            <div>
                                <div class="spin-panel-label" style="margin-bottom:6px;margin-top:2px">Options</div>
                                <div class="spin-options-row" style="margin-bottom:6px">
                                    <button id="spin-guests-btn" class="spin-opt-btn${this._showGuests ? ' on' : ''}"
                                        onclick="spinView.toggleGuests()">Show Guests</button>
                                    <button id="spin-elim-btn" class="spin-opt-btn${this._eliminateWinner ? ' on' : ''}"
                                        onclick="spinView.toggleEliminate()">Remove winner</button>
                                </div>
                            </div>

                            <div>
                                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                                    <div class="spin-panel-label">Profiles</div>
                                </div>
                                <div class="spin-profiles-list" id="spin-profiles"></div>
                            </div>

                            <div>
                                <div class="spin-panel-label" style="margin-bottom:6px">Add name</div>
                                <div class="spin-add-row">
                                    <input id="spin-name-input" class="spin-name-input"
                                        placeholder="Name…"
                                        onkeydown="if(event.key==='Enter')spinView.addCustom()">
                                    <button class="spin-add-icon-btn" onclick="spinView.addCustom()">+</button>
                                </div>
                            </div>

                            <div>
                                <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
                                    <div class="spin-panel-label" id="spin-queue-label">Hjul (0)</div>
                                    <button class="spin-clear-btn" style="width:auto;padding:3px 8px"
                                        onclick="spinView.clearAll()">Clear</button>
                                </div>
                                <div class="spin-queue" id="spin-queue"></div>
                            </div>

                        </div>
                    </div>

                </div>
            </div>
        `;
        this._renderProfiles();
        this._renderQueue();
        this._draw();
    },

    // ─── Options toggles ─────────────────────────────────

    toggleGuests() {
        this._showGuests = !this._showGuests;
        const btn = document.getElementById('spin-guests-btn');
        if (btn) btn.classList.toggle('on', this._showGuests);
        this._renderProfiles();
    },

    toggleEliminate() {
        this._eliminateWinner = !this._eliminateWinner;
        const btn = document.getElementById('spin-elim-btn');
        if (btn) btn.classList.toggle('on', this._eliminateWinner);
    },

    // ─── Player management ───────────────────────────────

    _renderProfiles() {
        const el = document.getElementById('spin-profiles');
        if (!el) return;
        let people = (app.state.people || []).filter(p => p.active);
        if (!this._showGuests) people = people.filter(p => !p.is_guest);
        if (!people.length) {
            el.innerHTML = `<div class="spin-panel-hint" style="grid-column:1/-1">${
                this._showGuests ? 'No profiles' : 'No profiles (guests hidden)'
            }</div>`;
            return;
        }
        el.innerHTML = people.map(p => {
            const on = this._selectedIds.has(p.id);
            const label = p.nickname || p.name;
            return `<div class="spin-chip${on ? ' on' : ''}" onclick="spinView.toggleProfile(${p.id})">
                <img src="${grid.avatarSrc(p.image_path)}" alt="">
                <span>${label}</span>
            </div>`;
        }).join('');
    },

    _renderQueue() {
        const queue = document.getElementById('spin-queue');
        const label = document.getElementById('spin-queue-label');
        if (!queue) return;
        if (label) label.textContent = `Wheel (${this._players.length})`;
        if (!this._players.length) {
            queue.innerHTML = '<div class="spin-panel-hint">Add players</div>';
            this._draw();
            return;
        }
        queue.innerHTML = this._players.map((p, i) => `
            <div class="spin-queue-item">
                <div class="spin-dot" style="background:${this.COLORS[i % this.COLORS.length]}"></div>
                <span class="spin-queue-name">${p.name}</span>
                <button class="spin-rm-btn" onclick="spinView.removePlayer(${i})">✕</button>
            </div>`).join('');
        this._draw();
    },

    toggleProfile(id) {
        const person = (app.state.people || []).find(p => p.id === id);
        if (!person) return;
        if (this._selectedIds.has(id)) {
            this._selectedIds.delete(id);
            this._players = this._players.filter(p => p.profileId !== id);
        } else {
            this._selectedIds.add(id);
            this._players.push({ name: person.nickname || person.name, profileId: id });
        }
        this._renderProfiles();
        this._renderQueue();
    },

    addCustom() {
        const input = document.getElementById('spin-name-input');
        if (!input) return;
        const name = input.value.trim();
        if (!name) return;
        this._players.push({ name });
        input.value = '';
        this._renderQueue();
    },

    removePlayer(i) {
        const p = this._players[i];
        if (p?.profileId) this._selectedIds.delete(p.profileId);
        this._players.splice(i, 1);
        this._renderProfiles();
        this._renderQueue();
    },

    clearAll() {
        this._players = [];
        this._selectedIds.clear();
        this._renderProfiles();
        this._renderQueue();
    },

    // ─── Canvas drawing ──────────────────────────────────

    _draw(angle) {
        const canvas = document.getElementById('spin-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const W = canvas.width, H = canvas.height;
        const cx = W / 2, cy = H / 2;
        const r = Math.min(cx, cy) - 6;
        const a = angle ?? this._angle;

        ctx.clearRect(0, 0, W, H);

        const n = this._players.length;

        if (n === 0) {
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, 2 * Math.PI);
            const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
            grad.addColorStop(0, '#2a2e3e');
            grad.addColorStop(1, '#1c1f2a');
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.06)';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255,255,255,0.25)';
            ctx.font = 'bold 15px -apple-system,sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('Add players →', cx, cy);
            return;
        }

        const seg = (2 * Math.PI) / n;

        // Drop shadow
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.35)';
        ctx.shadowBlur = 24;
        ctx.shadowOffsetY = 10;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.fillStyle = '#000';
        ctx.fill();
        ctx.restore();

        // Segments
        for (let i = 0; i < n; i++) {
            const start = a + i * seg;
            const end = start + seg;
            const color = this.COLORS[i % this.COLORS.length];

            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, r, start, end);
            ctx.closePath();
            ctx.fillStyle = color;
            ctx.fill();

            ctx.strokeStyle = 'rgba(255,255,255,0.3)';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Label
            ctx.save();
            ctx.translate(cx, cy);
            ctx.rotate(start + seg / 2);
            const fontSize = n > 12 ? 10 : n > 8 ? 12 : 14;
            ctx.font = `700 ${fontSize}px -apple-system,BlinkMacSystemFont,sans-serif`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const maxW = r * 0.68;
            let lbl = this._players[i].name;
            while (ctx.measureText(lbl).width > maxW && lbl.length > 1) lbl = lbl.slice(0, -1);
            if (lbl !== this._players[i].name) lbl += '…';
            ctx.shadowColor = 'rgba(0,0,0,0.45)';
            ctx.shadowBlur = 4;
            ctx.fillStyle = '#fff';
            ctx.fillText(lbl, r - 16, 0);
            ctx.restore();
        }

        // Outer ring
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, 2 * Math.PI);
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 3;
        ctx.stroke();

        // Hub shadow
        ctx.beginPath();
        ctx.arc(cx, cy, 23, 0, 2 * Math.PI);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fill();

        // Hub
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, 2 * Math.PI);
        ctx.fillStyle = '#fff';
        ctx.shadowColor = 'rgba(0,0,0,0.25)';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Center dot
        ctx.beginPath();
        ctx.arc(cx, cy, 8, 0, 2 * Math.PI);
        ctx.fillStyle = '#FF6B6B';
        ctx.fill();
    },

    // ─── Spin animation ──────────────────────────────────

    spin() {
        if (this._isSpinning) return;
        if (this._players.length < 2) {
            toast.show('Add at least 2 players', true);
            return;
        }

        this._isSpinning = true;
        const btn = document.getElementById('spin-btn');
        if (btn) btn.disabled = true;

        const spins = 7 + Math.floor(Math.random() * 6);
        const extra = Math.random() * 2 * Math.PI;
        const total = spins * 2 * Math.PI + extra;
        const duration = 5200 + Math.random() * 1000;
        const startAngle = this._angle;
        const startTime = performance.now();

        const tick = (now) => {
            const t = Math.min((now - startTime) / duration, 1);
            const eased = 1 - Math.pow(1 - t, 4);
            this._angle = startAngle + total * eased;
            this._draw(this._angle);
            if (t < 1) {
                this._animFrame = requestAnimationFrame(tick);
            } else {
                this._angle = startAngle + total;
                this._isSpinning = false;
                if (btn) btn.disabled = false;
                this._announceWinner();
            }
        };

        this._animFrame = requestAnimationFrame(tick);
    },

    _winnerIndex() {
        const n = this._players.length;
        const seg = (2 * Math.PI) / n;
        const normalized = ((-this._angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        return Math.floor(normalized / seg) % n;
    },

    _announceWinner() {
        const idx = this._winnerIndex();
        const winner = this._players[idx];
        const color = this.COLORS[idx % this.COLORS.length];

        this._startConfetti();

        const elim = this._eliminateWinner;
        const overlay = document.createElement('div');
        overlay.className = 'spin-winner-overlay';
        overlay.id = 'spin-winner-overlay';
        overlay.innerHTML = `
            <div class="spin-winner-card">
                <span class="spin-winner-trophy">🏆</span>
                <div class="spin-winner-subtitle">The winner is</div>
                <div class="spin-winner-name" style="color:${color}">${winner.name}</div>
                <div class="spin-winner-btns">
                    ${elim ? `
                        <button class="spin-winner-again" onclick="spinView.eliminateAndContinue(${idx})">
                            Remove winner &amp; continue
                        </button>
                        <button class="spin-winner-stop" onclick="spinView.closeWinner()">Stop game</button>
                    ` : `
                        <button class="spin-winner-again" onclick="spinView.closeWinner()">
                            Play again!
                        </button>
                    `}
                </div>
            </div>
        `;
        document.body.appendChild(overlay);
    },

    // Remove the winner from the wheel and keep playing
    eliminateAndContinue(idx) {
        const el = document.getElementById('spin-winner-overlay');
        if (el) el.remove();
        this._stopConfetti();

        this.removePlayer(idx);

        if (this._players.length < 2) {
            if (this._players.length === 1) {
                // One player left - announce them as ultimate winner
                const last = this._players[0];
                const lastColor = this.COLORS[0];
                this._startConfetti();
                const overlay = document.createElement('div');
                overlay.className = 'spin-winner-overlay';
                overlay.id = 'spin-winner-overlay';
                overlay.innerHTML = `
                    <div class="spin-winner-card">
                        <span class="spin-winner-trophy">🥇</span>
                        <div class="spin-winner-subtitle">Sidste spiller tilbage</div>
                        <div class="spin-winner-name" style="color:${lastColor}">${last.name}</div>
                        <div class="spin-winner-btns">
                            <button class="spin-winner-again" onclick="spinView.closeWinner()">
                                🔄 &nbsp;Spil igen
                            </button>
                        </div>
                    </div>
                `;
                document.body.appendChild(overlay);
            }
            // 0 players: wheel already shows empty state from removePlayer → _renderQueue → _draw
        }
    },

    closeWinner() {
        const el = document.getElementById('spin-winner-overlay');
        if (el) el.remove();
        this._stopConfetti();
    },

    // ─── Confetti ────────────────────────────────────────

    _startConfetti() {
        const canvas = document.getElementById('confetti-canvas');
        if (!canvas) return;
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
        canvas.style.display = 'block';
        const ctx = canvas.getContext('2d');

        const palette = [
            '#FF6B6B','#4ECDC4','#45B7D1','#FFE66D',
            '#A8E6CF','#FF8B94','#C084FC','#F97316',
        ];
        const emojis = ['🎉','🎊','✨','⭐','🌟','🎈'];

        const pieces = [];
        for (let i = 0; i < 140; i++) {
            const isEmoji = Math.random() < 0.08;
            pieces.push({
                x: Math.random() * canvas.width,
                y: -20 - Math.random() * 180,
                w: isEmoji ? 0 : 7 + Math.random() * 9,
                h: isEmoji ? 0 : 4 + Math.random() * 5,
                color: palette[Math.floor(Math.random() * palette.length)],
                angle: Math.random() * Math.PI * 2,
                vx: (Math.random() - 0.5) * 5,
                vy: 2.5 + Math.random() * 4.5,
                va: (Math.random() - 0.5) * 0.16,
                opacity: 1,
                isEmoji,
                emoji: emojis[Math.floor(Math.random() * emojis.length)],
            });
        }

        const animate = () => {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            let alive = false;
            for (const p of pieces) {
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.07;
                p.angle += p.va;
                if (p.y < canvas.height + 40) alive = true;
                if (p.y > canvas.height - 100) p.opacity = Math.max(0, p.opacity - 0.025);

                ctx.save();
                ctx.globalAlpha = p.opacity;
                ctx.translate(p.x, p.y);
                ctx.rotate(p.angle);
                if (p.isEmoji) {
                    ctx.font = '18px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(p.emoji, 0, 0);
                } else {
                    ctx.fillStyle = p.color;
                    ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
                }
                ctx.restore();
            }
            if (alive) {
                this._confettiFrame = requestAnimationFrame(animate);
            } else {
                canvas.style.display = 'none';
            }
        };

        if (this._confettiFrame) cancelAnimationFrame(this._confettiFrame);
        this._confettiFrame = requestAnimationFrame(animate);
    },

    _stopConfetti() {
        if (this._confettiFrame) {
            cancelAnimationFrame(this._confettiFrame);
            this._confettiFrame = null;
        }
        const canvas = document.getElementById('confetti-canvas');
        if (canvas) {
            canvas.style.display = 'none';
            canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
        }
    },
};
