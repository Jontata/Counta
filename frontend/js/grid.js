const grid = {
    render(people) {
        const showGuests = localStorage.getItem('show_guests') === '1';
        const visible = showGuests ? people : people.filter(p => !p.is_guest);
        const sorted = [...visible].sort((a, b) => {
            const aRoom = a.user_id ? String(a.user_id) : null;
            const bRoom = b.user_id ? String(b.user_id) : null;
            if (!aRoom && !bRoom) return 0;
            if (!aRoom) return 1;
            if (!bRoom) return -1;
            return aRoom.localeCompare(bRoom, undefined, { numeric: true });
        });
        const container = document.getElementById('main-content');
        container.innerHTML = `
            <div class="person-grid">
                ${sorted.map(p => `
                    <div class="person-card" onclick="app.onPersonTap(${p.id})">
                        <div class="person-photo">
                            ${grid.avatarHtml(p)}
                        </div>
                        <div class="person-info">
                            ${p.user_id ? `<div class="person-user-id">${p.user_id}</div>` : ''}
                            <div class="person-name">${p.name}</div>
                            ${p.is_guest ? `<div class="person-guest-badge">Guest</div>` : ''}
                        </div>
                    </div>`).join('')}
            </div>`;
    },

    DEFAULT_SVG: `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"><circle cx="50" cy="38" r="18" fill="rgba(255,255,255,0.55)"/><path d="M50 60c-20 0-34 12-34 26v14h68V86c0-14-14-26-34-26z" fill="rgba(255,255,255,0.55)"/></svg>`,

    get defaultSrc() {
        if (app.state?.defaultAvatarPath) return '/' + app.state.defaultAvatarPath;
        return 'data:image/svg+xml,' + encodeURIComponent(this.DEFAULT_SVG);
    },

    hasPhoto(path) {
        return path && path.startsWith('uploads/');
    },

    avatarHtml(person) {
        if (grid.hasPhoto(person.image_path)) {
            return `<img class="person-avatar" src="${grid.imgSrc(person.image_path)}" alt="${person.name}">`;
        }
        return `<svg class="person-avatar person-avatar--default" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
            <circle cx="50" cy="38" r="18" fill="currentColor"/>
            <path d="M50 60c-20 0-34 12-34 26v14h68V86c0-14-14-26-34-26z" fill="currentColor"/>
        </svg>`;
    },

    avatarSrc(path) {
        return grid.hasPhoto(path) ? grid.imgSrc(path) : grid.defaultSrc;
    },

    imgSrc(path) {
        if (path.startsWith('uploads/')) return '/' + path;
        return '/static/assets/' + path;
    }
};
