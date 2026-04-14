const theme = {
    isDark() {
        return document.documentElement.getAttribute('data-theme') === 'dark';
    },

    toggle() {
        this.apply(this.isDark() ? 'light' : 'dark');
    },

    apply(t) {
        if (t === 'dark') {
            document.documentElement.setAttribute('data-theme', 'dark');
        } else {
            document.documentElement.removeAttribute('data-theme');
        }
        localStorage.setItem('theme', t);
    },

    init() {
        // Apply saved preference (FOUC already prevented by inline head script)
        const saved = localStorage.getItem('theme') || 'light';
        this.apply(saved);
    },
};

theme.init();
