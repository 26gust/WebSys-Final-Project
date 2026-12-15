const API_URL = ['localhost', '127.0.0.1'].includes(location.hostname)
    ? 'http://localhost:3000/api'
    : 'https://websys-final-project.onrender.com/api';
const PORTAL_URL = 'https://ccsbhjpegxyifgyzonaa.supabase.co/functions/v1/portal';

async function portal(action, fields = {}, token = '') {
    const response = await fetch(PORTAL_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: JSON.stringify({ ...fields, action }),
        signal: AbortSignal.timeout(45000)
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.message || 'Service unavailable.'), { status: response.status });
    return result;
}

// Avoid restoring a signed-out dashboard from browser history.
window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
});
