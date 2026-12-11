export function fmtSize(bytes) {
    if (!bytes) return '0.00 B';
    const e = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, e)).toFixed(2) + ' ' + ' KMGTP'.charAt(e).trim() + 'B';
}

export function fmtCount(count) {
    return Number(count).toLocaleString();
}

export function isWebUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url);
}

export function urlHost(url) {
    try {
        return new URL(url).host;
    } catch {
        return url;
    }
}
