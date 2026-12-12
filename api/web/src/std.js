function std() {
    window.stdurl = function(url) {
        try {
            url = new URL(url);
        } catch (err) {
            url = new URL(url, window.location.origin);
        }

        // Allow serving through Vue for hotloading
        if (url.hostname === 'localhost') url.port = '4999'

        return url;
    }

    /**
     * Standardize interactions with the backend API
     *
     * @param {URL|String} url          - Full URL or API fragment to request
     * @param {Object} [opts={}]        - Options
     * @param {Boolean} [redirect=true] - Reload the page on a 401, logging the user out. Pass false to throw instead
     */
    window.std = async function(url, opts = {}, redirect = true) {
        url = window.stdurl(url)

        try {
            if (!opts.headers) opts.headers = {};

            if (!(opts.body instanceof FormData) && typeof opts.body === 'object' && !opts.headers['Content-Type']) {
                opts.body = JSON.stringify(opts.body);
                opts.headers['Content-Type'] = 'application/json';
            }

            if (localStorage.token && !opts.headers.Authorization) {
                opts.headers['Authorization'] = 'Bearer ' + localStorage.token;
            }

            const res = await fetch(url, opts);

            let bdy = {};
            if (res.status === 401 && redirect) {
                delete localStorage.token;
                return window.location.reload();
            } else if (res.status < 200 || res.status >= 400) {
                try {
                    bdy = await res.json();
                } catch {
                    const err = new Error(`Status Code: ${res.status}`);
                    err.status = res.status;
                    throw err;
                }

                const err = new Error(bdy.message || `Status Code: ${res.status}`);
                err.status = res.status;
                err.body = bdy;
                throw err;
            }

            return await res.json();
        } catch (err) {
            const wrapped = new Error(err.message);
            wrapped.status = err.status;
            wrapped.body = err.body;
            throw wrapped;
        }
    }
}

export default std;
