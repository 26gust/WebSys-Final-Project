const form = document.getElementById('loginForm');
const loginId = document.getElementById('studentNumber');
const password = document.getElementById('password');
const toggle = document.getElementById('togglePassword');
const errorBox = document.getElementById('loginError');
const busy = document.getElementById('busy');
let admin = false;

function showError(message) {
    errorBox.textContent = message || '';
    errorBox.classList.toggle('show', Boolean(message));
}
function reveal(show) {
    password.type = show ? 'text' : 'password';
    toggle.ariaLabel = show ? 'Hide password' : 'Show password';
}
toggle.onclick = () => reveal(password.type === 'password');
form.oninput = () => {
    showError();
    if (!password.value) reveal(false);
};

const tabs = document.querySelectorAll('[data-role]');
for (const tab of tabs) {
    tab.onclick = () => {
        if (tab.getAttribute('aria-pressed') === 'true') return;
        admin = tab.dataset.role === 'admin';
        tabs.forEach(button => button.setAttribute('aria-pressed', button === tab));
        form.reset();
        reveal(false);
        showError();
        document.querySelector('.logo-section h1').textContent = admin ? 'RTU Administration' : 'RTU Student Services';
        document.querySelector('label[for="studentNumber"]').textContent = admin ? 'Admin username' : 'Student Number';
        loginId.placeholder = admin ? 'Enter your username' : 'e.g. 2025-123456';
    };
}

showError(sessionStorage.getItem('signInMessage'));
sessionStorage.removeItem('signInMessage');
form.onsubmit = async event => {
    event.preventDefault();
    if (!busy.hidden) return;
    showError();
    busy.hidden = false;
    busy.firstElementChild.textContent = 'Logging in…';
    document.getElementById('loginScreen').inert = true;
    const username = loginId.value.trim();
    try {
        if (admin) {
            const result = await portal('login', { username, password: password.value });
            sessionStorage.setItem('adminToken', result.token);
            location.replace('admin.html');
        } else {
            const response = await fetch(API_URL + '/auth/login', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentNumber: username, password: password.value }),
                signal: AbortSignal.timeout(90000)
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.message || 'Invalid credentials.');
            localStorage.setItem('user', JSON.stringify(result.user));
            localStorage.setItem('sessionId', result.sessionId);
            localStorage.setItem('token', result.token);
            location.replace('student.html');
        }
    } catch (error) {
        busy.hidden = true;
        document.getElementById('loginScreen').inert = false;
        showError(error instanceof TypeError || error instanceof SyntaxError ? 'Connection error. Please try again.' : error.message);
        password.focus();
    }
};
