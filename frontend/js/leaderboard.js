const leaderboardView = {
    async render() {
        const container = document.getElementById('main-content');
        container.innerHTML = '<div class="leaderboard"><h1>Leaderboard</h1><p style="color:var(--text-muted)">Loading...</p></div>';

        try {
            let data;
            try {
                data = await api.get('/api/leaderboard');
            } catch (err) {
                // Offline: compute from local events
                data = await localDb.getLocalLeaderboard(app.state.people, app.state.items);
            }

            const list = data.slice(0, 6).map((entry, i) => {
                const topClass = i < 3 ? ` top-${i + 1}` : '';
                const breakdownHtml = Object.entries(entry.breakdown)
                    .map(([name, count]) => `<span class="lb-breakdown-chip">${name}: ${count}</span>`)
                    .join('');

                return `
                    <div class="lb-row${topClass}">
                        <span class="lb-rank">${i + 1}</span>
                        <img class="lb-avatar" src="${grid.avatarSrc(entry.image_path)}" alt="${entry.name}">
                        <div class="lb-info">
                            <span class="lb-name">${entry.name}</span>
                            ${breakdownHtml ? `<div class="lb-breakdown">${breakdownHtml}</div>` : ''}
                        </div>
                        <span class="lb-total">${entry.total}</span>
                    </div>
                `;
            }).join('');

            container.innerHTML = `
                <div class="leaderboard">
                    <h1>Leaderboard</h1>
                    <div class="leaderboard-list">${list || '<p style="color:var(--text-muted)">No data yet</p>'}</div>
                </div>
            `;
        } catch (err) {
            container.innerHTML = '<div class="leaderboard"><h1>Leaderboard</h1><p style="color:var(--removal-red)">Failed to load</p></div>';
        }
    }
};
