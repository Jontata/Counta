const toast = {
    _timeout: null,

    show(message, isError = false) {
        const el = document.getElementById('toast');
        el.textContent = message;
        el.className = isError ? 'toast error' : 'toast';
        el.classList.remove('hidden');

        clearTimeout(this._timeout);
        this._timeout = setTimeout(() => {
            el.classList.add('hidden');
        }, 2000);
    }
};
