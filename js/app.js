const API_URL = 'https://websys-final-project.onrender.com/api';
const MAX_BOOKINGS_PER_DAY = 10;
// Keep in sync with backend/config/rules.js
// Finals demo: one working day. Standard lead times are 5, 5 and 3 respectively.
const PROCESSING_DAYS = { 'Student Registration Form': 1, 'Certificate of Enrollment': 1, 'Grade Slip': 1 };

// Holidays (YYYY-MM-DD) — automatically highlighted in yellow on the calendar
const HOLIDAY_DATES = {
    '2026-01-01': "New Year's Day",
    '2026-02-17': 'Chinese New Year',
    '2026-02-25': 'EDSA People Power Anniversary',
    '2026-04-02': 'Maundy Thursday',
    '2026-04-03': 'Good Friday',
    '2026-04-04': 'Black Saturday',
    '2026-04-09': 'Araw ng Kagitingan',
    '2026-05-01': 'Labor Day',
    '2026-06-12': 'Independence Day',
    '2026-08-21': 'Ninoy Aquino Day',
    '2026-08-31': 'National Heroes Day',
    '2026-11-01': "All Saints' Day",
    '2026-11-02': "All Souls' Day",
    '2026-11-30': 'Bonifacio Day',
    '2026-12-08': 'Feast of the Immaculate Conception',
    '2026-12-24': 'Christmas Eve',
    '2026-12-25': 'Christmas Day',
    '2026-12-30': 'Rizal Day',
    '2026-12-31': 'Last Day of the Year',
    '2027-01-01': "New Year's Day"
};

// State
let currentUser = null;
let appointments = [];
let selectedDoc = null;
let currentStep = 1;
let furthestStep = 1;
const CALENDAR_MONTHS = 48;
const HISTORY_MONTHS = 3;
let calendarMonth = todayISODate().slice(0, 7);
let requestedDate = '';
let countsLoaded = false;
const byId = id => document.getElementById(id);
const mobileLayout = matchMedia('(max-width: 800px)');
const tapCalendar = matchMedia('(max-width: 800px), (hover: none)');
const slots = ['08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM'];

function timeRange(start = '10:00 AM') {
    if (!slots.includes(start)) return start;
    const hour = parseInt(start, 10);
    return hour === 11 ? '11:00 AM – 12:00 PM' : `${hour}:00–${hour + 1}:00 ${start.slice(-2)}`;
}

let toastTimer;
function notify(message) {
    clearTimeout(toastTimer);
    byId('toast').textContent = message;
    byId('toast').hidden = false;
    toastTimer = setTimeout(() => byId('toast').hidden = true, 5000);
}

function setBusy(message = '') {
    byId('busy').hidden = !message;
    byId('busy').firstElementChild.textContent = message;
    byId('bookingScreen').inert = byId('loginScreen').inert = Boolean(message);
}

function syncMenu() {
    const shell = byId('bookingScreen');
    const open = shell.classList.contains('drawer-open') && mobileLayout.matches;
    const expanded = !shell.classList.contains('compact');
    const toggle = byId('menuToggle');
    toggle.setAttribute('aria-expanded', expanded);
    toggle.title = toggle.ariaLabel = expanded ? 'Collapse sidebar' : 'Expand sidebar';
    byId('openMenu').setAttribute('aria-expanded', open);
    document.querySelector('.main-wrapper').inert = open;
    if (open) document.querySelector('.nav-item.active').focus();
}

function closeMenu() {
    if (byId('bookingScreen').classList.contains('drawer-open')) {
        byId('bookingScreen').classList.remove('drawer-open');
        syncMenu();
        byId('openMenu').focus();
    }
}

function showPassword(show) {
    byId('password').type = show ? 'text' : 'password';
    byId('togglePassword').ariaLabel = show ? 'Hide password' : 'Show password';
}

function requestPurpose() {
    const value = byId('purpose').value;
    return value === 'Other' ? byId('otherPurpose').value.trim() : value;
}

function confirmAction(dialog, action) {
    dialog.returnValue = '';
    dialog.showModal();
    return new Promise(resolve => {
        dialog.addEventListener('close', () => resolve(dialog.returnValue === action), { once: true });
    });
}

function confirmCancellation(id) {
    const apt = appointments.find(a => a.id === id);
    byId('cancelDetails').textContent = `${apt.documentType} · ${formatReadableDate(apt.pickupDate)} · ${timeRange(apt.pickup_time)}`;
    return confirmAction(byId('cancelDialog'), 'cancel');
}

let selectedCalendarISO = null;
let availability = {};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    setTodayDateDisplay();
    setPickupDateBounds();
    initEventListeners();
    expireNotifications();
    checkAuth();
    renderHomeCalendar();
});

function initEventListeners() {
    // Auth
    document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
    byId('logoutBtn').onclick = async () => {
        if (!await confirmAction(byId('logoutDialog'), 'logout') || !currentUser) return;
        handleLogout();
        setBusy('Logging out…');
        // Logout clears the local session immediately. Keep the transition visible.
        setTimeout(() => {
            setBusy();
            byId('studentNumber').focus();
        }, 450);
    };
    byId('password').addEventListener('input', event => {
        if (!event.target.value) showPassword(false);
    });
    byId('togglePassword').onclick = () => showPassword(byId('password').type === 'password');
    byId('purpose').onchange = () => {
        byId('otherField').hidden = byId('purpose').value !== 'Other';
        if (!byId('otherField').hidden) byId('otherPurpose').focus();
    };
    for (const id of ['preferredTimeSlot', 'appointmentTimeSlot']) {
        for (const start of slots) byId(id).add(new Option(timeRange(start), start, start === '10:00 AM', start === '10:00 AM'));
    }
    byId('menuToggle').onclick = () => {
        byId('bookingScreen').classList.toggle('compact');
        syncMenu();
    };
    byId('openMenu').onclick = () => {
        byId('bookingScreen').classList.add('drawer-open');
        syncMenu();
    };
    byId('shade').onclick = closeMenu;
    byId('closeMenu').onclick = closeMenu;
    byId('bell').onclick = () => {
        byId('toast').hidden = true;
        expireNotifications();
    };
    mobileLayout.onchange = () => { closeMenu(); syncMenu(); };
    tapCalendar.onchange = renderHomeCalendar;
    syncMenu();
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
            hideDayHint();
            closeMenu();
        }
    });
    byId('newRequest').onclick = () => switchView('requestView', 'Request Documents');
    window.addEventListener('resize', hideDayHint);
    window.addEventListener('scroll', hideDayHint, { passive: true });
    document.addEventListener('pointerdown', event => {
        if (!event.target.closest('.calendar-day.closed')) hideDayHint();
    });
    byId('calendarDayPopover').onclick = event => {
        if (event.target === event.currentTarget) closeCalendarPopover();
    };
    let today = todayISODate();
    setInterval(() => {
        if (today === todayISODate()) return;
        today = todayISODate();
        expireNotifications();
        setTodayDateDisplay();
        setPickupDateBounds();
        if (currentUser) loadAppointments();
    }, 30000);

    // Clear login error when typing
    ['studentNumber', 'password'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', clearLoginError);
    });

    // Re-check session when switching back to this Chrome window/tab
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && currentUser) {
            loadAppointments();
        }
    });

    // Sidebar navigation
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            switchView(btn.dataset.view, btn.dataset.breadcrumb);
        });
    });

    // Document catalog cards -> open 3-step wizard
    document.querySelectorAll('.document-card').forEach(card => {
        const days = PROCESSING_DAYS[card.dataset.docName];
        card.querySelector('.doc-meta').textContent = days + (days === 1 ? ' working day' : ' working days');
        card.addEventListener('click', () => openRequestWizard(card));
    });

    // Wizard navigation
    document.querySelectorAll('.step-item').forEach(button => {
        button.onclick = () => goToWizardStep(Number(button.dataset.step));
    });
    document.getElementById('backToCatalogBtn')?.addEventListener('click', showDocumentCatalog);
    document.getElementById('step1BackBtn')?.addEventListener('click', showDocumentCatalog);
    byId('step1NextBtn').onclick = () => goToWizardStep(2);
    byId('step2BackBtn').onclick = () => goToWizardStep(1);
    byId('step2NextBtn').onclick = () => goToWizardStep(3);
    byId('step3BackBtn').onclick = () => goToWizardStep(2);

    // Step 3 submit -> POST /api/appointments
    document.getElementById('documentRequestForm')?.addEventListener('submit', handleRequestSubmit);

    // My Requests filters
    document.getElementById('requestStatusFilter')?.addEventListener('change', renderRequestsTable);
    document.getElementById('requestSearchInput')?.addEventListener('input', renderRequestsTable);

    // Appointments pickup scheduler form
    document.getElementById('appointmentForm')?.addEventListener('submit', handleSchedulePickup);
}

// =========================================================
// AUTHENTICATION & SINGLE-BROWSER SESSION ENFORCEMENT
// =========================================================

function getAuthHeaders(extraHeaders = {}) {
    const token = localStorage.getItem('token') || '';
    const sessionId = localStorage.getItem('sessionId') || '';
    return {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        'x-session-id': sessionId,
        ...extraHeaders
    };
}

function forceSessionLogout(message = 'You were logged out because this account signed in on another browser.') {
    handleLogout();
    const errorEl = document.getElementById('loginError');
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.add('show');
    }

}

function checkAuth() {
    const user = localStorage.getItem('user');
    if (user) {
        try {
            currentUser = JSON.parse(user);
            showScreen('bookingScreen');
            loadUserData();
        } catch {
            localStorage.removeItem('user');
            localStorage.removeItem('token');
            localStorage.removeItem('sessionId');
            showScreen('loginScreen');
        }
    } else {
        showScreen('loginScreen');
    }
}

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId)?.classList.add('active');
}

function clearLoginError() {
    const errorEl = document.getElementById('loginError');
    if (!errorEl) return;
    errorEl.textContent = '';
    errorEl.classList.remove('show');
}

async function handleLogin(e) {
    e.preventDefault();

    const studentNumber = document.getElementById('studentNumber').value.trim();
    const password = document.getElementById('password').value;
    const errorEl = document.getElementById('loginError');
    const submitBtn = e.target.querySelector('button[type="submit"]');

    clearLoginError();
    if (submitBtn.disabled) return;
    const form = e.currentTarget;
    form.setAttribute('aria-busy', 'true');
    setBusy('Logging in…');
    submitBtn.disabled = true;

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentNumber, password })
        });

        const data = await response.json();

        if (response.ok) {
            appointments = [];
            selectedCalendarISO = null;
            closeCalendarPopover();
            currentUser = data.user;
            localStorage.setItem('user', JSON.stringify(currentUser));
            localStorage.setItem('token', data.token);
            if (data.sessionId) {
                localStorage.setItem('sessionId', data.sessionId);
            } else {
                localStorage.removeItem('sessionId');
            }
            showScreen('bookingScreen');
            showPassword(false);
            byId('loginForm').reset();
            switchView('homeView', 'Home');
            loadUserData();
        } else {
            errorEl.textContent = data.message || 'Invalid credentials';
            errorEl.classList.add('show');
        }
    } catch (error) {
        errorEl.textContent = 'Connection error. Please try again.';
        errorEl.classList.add('show');
    } finally {
        form.removeAttribute('aria-busy');
        setBusy();
        if (!currentUser) byId('password').focus();
        submitBtn.disabled = false;
    }
}

function handleLogout() {
    loadSequence++;
    setScheduleLoading(false);
    closeMenu();
    byId('notifications').hidePopover();
    byId('logoutDialog').close();
    byId('cancelDialog').close();
    byId('toast').hidden = true;
    byId('updates').replaceChildren();
    byId('markRead').onclick = null;
    byId('unread').hidden = true;
    byId('requestSearchInput').value = '';
    byId('requestStatusFilter').value = 'all';
    byId('appointmentForm').reset();
    byId('documentRequestForm').reset();
    showPassword(false);
    countsLoaded = false;
    requestedDate = '';
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('sessionId');
    currentUser = null;
    appointments = [];
    availability = {};
    selectedCalendarISO = null;
    calendarMonth = todayISODate().slice(0, 7);
    closeCalendarPopover();
    renderDashboardStats();
    renderHomeCalendar();
    renderRequestsTable();
    renderAppointmentsView();
    document.getElementById('loginForm')?.reset();
    clearLoginError();
    showScreen('loginScreen');
}

// =========================================================
// WORKSPACE NAVIGATION & USER PROFILE
// =========================================================

function loadUserData() {
    const fullName = currentUser.fullName || currentUser.name || currentUser.studentNumber || 'Student';
    const studentNum = currentUser.studentNumber || '';
    const initials = getInitials(fullName);

    document.getElementById('userName').textContent = fullName;
    document.getElementById('userStudentNumber').textContent = studentNum;
    const givenName = fullName.includes(',') ? fullName.split(',')[1].trim() : fullName;
    byId('welcomeUserName').textContent = givenName.split(/\s+/)[0];
    byId('userName').title = fullName;
    document.getElementById('sidebarAvatar').textContent = initials;

    return loadAppointments({ showLoading: true });
}

function switchView(viewId, breadcrumbText) {
    hideDayHint();
    byId('toast').hidden = true;
    closeMenu();
    requestedDate = '';
    window.scrollTo(0, 0);
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.view === viewId);
        if (item.dataset.view === viewId) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });

    if (breadcrumbText) {
        document.getElementById('breadcrumbCurrent').textContent = breadcrumbText;
    }

    if (viewId === 'requestView') {
        closeCalendarPopover();
        showDocumentCatalog();
    } else if (viewId === 'homeView') {
        renderHomeCalendar();
    }
}

// =========================================================
// REQUEST DOCUMENTS: CATALOG + 3-STEP WIZARD
// =========================================================

function openRequestWizard(card) {
    selectedDoc = {
        id: card.dataset.docId,
        name: card.dataset.docName,
        days: card.querySelector('.doc-meta').textContent,
        fee: Number(card.dataset.docFee || 50)
    };

    document.getElementById('wizardDocTitle').textContent = selectedDoc.name;
    document.getElementById('wizardDocMeta').textContent =
        `${selectedDoc.days} • PHP ${selectedDoc.fee} per copy`;

    document.getElementById('documentRequestForm').reset();
    document.getElementById('documentType').value = selectedDoc.name;
    document.getElementById('preferredTimeSlot').value = '10:00 AM';

    document.getElementById('documentCatalog').classList.remove('active');
    document.getElementById('requestWizard').classList.add('active');
    const earliest = earliestPickup(selectedDoc.name);
    byId('otherField').hidden = true;
    byId('preferredPickupDate').value = requestedDate;
    byId('preferredPickupDate').min = earliest;
    document.getElementById('processingNote').textContent =
        `Processing takes ${selectedDoc.days}. Earliest pickup: ${formatReadableDate(earliest)}.`;
    furthestStep = 1;
    goToWizardStep(1);
}

function showDocumentCatalog() {
    document.getElementById('requestWizard').classList.remove('active');
    document.getElementById('documentCatalog').classList.add('active');
    selectedDoc = null;
}

function goToWizardStep(step) {
    if (step > currentStep && !requestPurpose()) {
        notify('Please enter the purpose of your document request.');
        byId(byId('purpose').value === 'Other' ? 'otherPurpose' : 'purpose').focus();
        return;
    }
    if (step === 3) {
        const date = byId('preferredPickupDate').value;
        const error = date ? pickupDateError(date, selectedDoc.name) : 'Please select a preferred pickup date.';
        if (error) {
            if (currentStep !== 2) showWizardStep(2);
            notify(error);
            byId('preferredPickupDate').focus();
            return;
        }
        updateRequestReview();
    }
    showWizardStep(step);
}

function showWizardStep(step) {
    window.scrollTo(0, 0);
    byId('toast').hidden = true;
    currentStep = step;
    furthestStep = Math.max(furthestStep, step);

    document.querySelectorAll('.wizard-step').forEach((el, idx) => {
        el.classList.toggle('active', idx + 1 === step);
    });

    document.querySelectorAll('.stepper .step-item').forEach(el => {
        const itemStep = Number(el.dataset.step);
        el.disabled = itemStep > furthestStep;
        if (itemStep === step) el.setAttribute('aria-current', 'step');
        else el.removeAttribute('aria-current');
        el.classList.toggle('completed', itemStep < step);
    });
}

function updateRequestReview() {
    const pickupDate = document.getElementById('preferredPickupDate').value;
    const timeSlot = document.getElementById('preferredTimeSlot').value;

    const fullName = currentUser.fullName || currentUser.studentNumber;
    const purpose = requestPurpose();

    document.getElementById('reviewStudent').textContent = `${fullName} - ${currentUser.studentNumber}`;
    document.getElementById('reviewPurpose').textContent = purpose;
    document.getElementById('reviewPickup').textContent = `${formatReadableDate(pickupDate)} · ${timeRange(timeSlot)}`;
    document.getElementById('reviewLocation').textContent = 'Management Information System Office (MISO)';
    document.getElementById('reviewAmount').textContent = `PHP ${selectedDoc.fee.toFixed(2)}`;
}

// Calls existing POST /api/appointments with exact payload and updates UI immediately
async function handleRequestSubmit(e) {
    e.preventDefault();
    if (currentStep < 3) return goToWizardStep(currentStep + 1);
    if (!byId('busy').hidden) return;

    const pickupDate = document.getElementById('preferredPickupDate').value;
    const timeSlot = document.getElementById('preferredTimeSlot').value;
    const documentType = document.getElementById('documentType').value;
    const purpose = requestPurpose();

    if (!pickupDate || !documentType || !purpose) {
        notify('Please complete all required fields.');
        return;
    }

    const appointmentData = {
        pickupDate: pickupDate,
        pickupTime: timeSlot,
        documentType: documentType,
        purpose: purpose
    };

    const confirmBtn = document.getElementById('confirmRequestBtn');
    setBusy('Submitting request…');
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Submitting...';

    try {
        const response = await fetch(`${API_URL}/appointments`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(appointmentData)
        });

        if ([401, 403].includes(response.status)) {
            forceSessionLogout();
            return;
        }

        const data = await response.json();

        if (response.ok) {
            document.getElementById('documentRequestForm').reset();
            showDocumentCatalog();
            byId('requestSearchInput').value = '';
            byId('requestStatusFilter').value = 'all';
            switchView('myRequestsView', 'My Requests');
            await loadAppointments({ showLoading: true });
            if (currentUser) notify(`Request approved. Pickup on ${formatReadableDate(pickupDate)}, ${timeRange(timeSlot)}.`);
        } else {
            if (response.status === 409) {
                goToWizardStep(2);
                await loadAppointments();
            }
            notify(data.message || 'Failed to book appointment');
        }
    } catch (error) {
        notify('Connection error. Please try again.');
    } finally {
        setBusy();
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Confirm Request';
    }
}

// =========================================================
// FETCH APPOINTMENTS (API UNCHANGED) & RENDER ALL VIEWS
// =========================================================

function normalizeAppointment(apt) {
    return {
        ...apt,
        studentNumber: apt.studentNumber || apt.student_number || '',
        pickupDate: apt.pickupDate || apt.pickup_date || apt.preferredPickupDate || '',
        documentType: apt.documentType || apt.document_type || '',
        createdAt: apt.createdAt || apt.created_at || ''
    };
}

function setScheduleLoading(loading) {
    byId('bookingScreen').classList.toggle('loading-schedule', loading);
    byId('loadingStatus').textContent = loading ? 'Loading requests and pickup availability…' : '';
    for (const region of document.querySelectorAll('[data-schedule]')) {
        region.inert = loading;
        region.setAttribute('aria-busy', String(loading));
    }
}

let loadSequence = 0;
async function loadAppointments({ showLoading = false } = {}) {
    if (!currentUser) return;
    const sequence = ++loadSequence;
    // Keep existing content visible on background refreshes (e.g. tab focus).
    if (showLoading) setScheduleLoading(true);
    const student = currentUser.studentNumber;
    const options = { headers: getAuthHeaders() };
    try {
        const [response, counts] = await Promise.all([
            fetch(`${API_URL}/appointments/${encodeURIComponent(student)}`, options),
            fetch(`${API_URL}/appointments/availability`, options).catch(() => null)
        ]);
        const data = await response.json();
        const capacity = counts?.ok ? await counts.json() : null;
        if (sequence !== loadSequence || !currentUser) return;
        if ([401, 403].includes(response.status)) {
            forceSessionLogout(response.status === 403 ? 'Session expired. Please log in again.' : undefined);
            return;
        }
        if (!response.ok || !Array.isArray(data)) throw new Error('Invalid appointments response');
        appointments = data.map(normalizeAppointment);
        availability = capacity || {};
        countsLoaded = Boolean(capacity);
        renderDashboardStats();
        renderHomeCalendar();
        renderRequestsTable();
        renderAppointmentsView();
        renderNotifications();
        if (!capacity) notify('Pickup availability could not be loaded. Refresh to retry.');
    } catch (error) {
        if (!currentUser || sequence !== loadSequence) return;
        availability = {};
        countsLoaded = false;
        byId('nextPickup').classList.remove('upcoming');
        byId('nextPickup').textContent = 'Could not refresh your schedule. Reload to retry.';
        renderHomeCalendar();
        notify('Could not refresh your requests. Reload to retry.');
        console.error('Failed to load appointments:', error);
    } finally {
        if (sequence === loadSequence) setScheduleLoading(false);
    }
}

function renderDashboardStats() {
    const next = appointments.filter(a => a.pickupDate >= todayISODate() &&
        !['Completed', 'Cancelled'].includes(getAppointmentStatus(a)))
        .sort((a, b) => a.pickupDate.localeCompare(b.pickupDate) || slots.indexOf(a.pickup_time) - slots.indexOf(b.pickup_time))[0];
    byId('nextPickup').classList.toggle('upcoming', Boolean(next));
    byId('nextPickup').textContent = next
        ? `Next pickup · ${next.documentType} · ${formatShortDate(next.pickupDate)} · ${timeRange(next.pickup_time)}`
        : 'No upcoming pickups scheduled.';
    const total = appointments.length;
    let inProgress = 0;
    let readyForPickup = 0;

    appointments.forEach(apt => {
        const status = getAppointmentStatus(apt);
        if (status === 'Processing') inProgress++;
        if (status === 'Ready for Pickup') readyForPickup++;
    });

    document.getElementById('statTotalRequests').textContent = padZero(total);
    document.getElementById('statInProgress').textContent = padZero(inProgress);
    document.getElementById('statReadyPickup').textContent = padZero(readyForPickup);
}

function renderRequestsTable() {
    const tbody = document.getElementById('requestsTableBody');
    const filterValue = document.getElementById('requestStatusFilter').value;
    const searchQuery = document.getElementById('requestSearchInput').value.trim().toLowerCase();

    const filtered = appointments.filter((apt, index) => {
        const status = getAppointmentStatus(apt);
        const docLabel = formatDocumentLabel(apt.documentType || apt.document_type).toLowerCase();
        const reqId = formatRequestId(apt, index).toLowerCase();

        const matchesStatus = filterValue === 'all' || status === filterValue;
        const matchesSearch = !searchQuery || docLabel.includes(searchQuery) || reqId.includes(searchQuery);
        return matchesStatus && matchesSearch;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="empty-state">No document requests found.</td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = filtered.map((apt, idx) => {
        const originalIdx = appointments.indexOf(apt);
        const reqId = formatRequestId(apt, originalIdx);
        const docLabel = formatDocumentLabel(apt.documentType || apt.document_type);
        const status = getAppointmentStatus(apt);
        const statusClass = status.toLowerCase().replace(/\s+/g, '-');
        const dateLabel = formatShortDate(apt.createdAt || apt.created_at || apt.pickupDate || apt.pickup_date);
        const pickupLabel = formatShortDate(apt.pickupDate || apt.pickup_date);
        const detailRowId = `req-detail-${idx}`;
        const canCancel = status !== 'Cancelled' && status !== 'Completed';
        const aptId = apt._id || apt.id || '';

        return `
            <tr class="request-row" data-detail-id="${detailRowId}">
                <td>
                    <div class="req-doc-name">${escapeHtml(docLabel)}</div>
                    <div class="req-id">${escapeHtml(reqId)}</div>
                </td>
                <td>${escapeHtml(dateLabel)}</td>
                <td>
                    <span class="status-badge status-${statusClass}">${escapeHtml(status)}</span>
                </td>
                <td class="text-right">
                    <button type="button" class="row-chevron-btn" aria-expanded="false" aria-label="Toggle request details">&rsaquo;</button>
                </td>
            </tr>
            <tr id="${detailRowId}" class="request-detail-row">
                <td colspan="4">
                    <div class="request-detail-box">
                        ${status === 'Cancelled' ? '' : `<div class="tracker">
                            <span>Approved</span><span>Processing</span>
                            <span class="${status === 'Processing' ? 'pending' : ''}">Ready for pickup</span>
                        </div>`}
                        <div><strong>Purpose:</strong> ${escapeHtml(apt.purpose || '—')}</div>
                        <div><strong>Pickup Date:</strong> ${escapeHtml(pickupLabel)} · ${escapeHtml(timeRange(apt.pickup_time))}</div>
                        <div><strong>Location:</strong> Management Information System Office (MISO)</div>
                        ${canCancel ? `
                            <div>
                                <button type="button"
                                        class="btn-danger-outline btn-sm btn-cancel-request"
                                        data-id="${escapeHtml(String(aptId))}">
                                    Cancel Request
                                </button>
                            </div>
                        ` : ''}
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    tbody.querySelectorAll('.request-row').forEach(row => {
        row.addEventListener('click', () => {
            const detailRow = document.getElementById(row.dataset.detailId);
            if (detailRow) {
                detailRow.classList.toggle('open');
                row.querySelector('button').setAttribute('aria-expanded', row.classList.toggle('expanded'));
            }
        });
    });

    tbody.querySelectorAll('.btn-cancel-request').forEach(bindCancellation);
}

function bindCancellation(button) {
    button.onclick = async () => {
        const id = button.dataset.id;
        if (!await confirmCancellation(id)) return;
        try {
            await updateAppointment(id, { status: 'Cancelled' });
            notify('Request cancelled. Your pickup slot has been released.');
        } catch (error) {
            notify(error.message);
        }
    };
}

async function updateAppointment(id, changes) {
    setBusy(changes.status ? 'Cancelling request…' : 'Saving schedule…');
    try {
        await saveAppointment(id, changes);
    } finally {
        setBusy();
    }
}

async function saveAppointment(id, changes) {
    const response = await fetch(`${API_URL}/appointments/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(changes)
    });
    if ([401, 403].includes(response.status)) {
        forceSessionLogout();
        throw new Error('Session ended. Please log in again.');
    }
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || 'Could not update the request.');
    }
    await loadAppointments({ showLoading: true });
}

function renderAppointmentsView() {
    const selectEl = document.getElementById('appointmentRequestSelect');
    const listEl = document.getElementById('appointmentsList');
    const active = appointments.filter(a => !['Cancelled', 'Completed'].includes(getAppointmentStatus(a)));

    const selected = selectEl.value;
    selectEl.innerHTML = '<option value="">Select request</option>';
    active.forEach(apt => {
        const label = `${formatDocumentLabel(apt.documentType)} (${formatRequestId(apt, appointments.indexOf(apt))})`;
        selectEl.appendChild(new Option(label, apt.id));
    });

    if (active.some(apt => apt.id === selected)) selectEl.value = selected;
    if (active.length === 0) {
        listEl.innerHTML = '<p class="empty-state">No scheduled pickups yet. Request a document to book a slot.</p>';
        return;
    }

    listEl.innerHTML = active.map(apt => `
        <div class="pickup-card">
            <div class="pickup-card-header"><h3>${escapeHtml(formatDocumentLabel(apt.documentType))}</h3></div>
            <div class="pickup-card-meta">${escapeHtml(formatShortDate(apt.pickupDate))} &bull; ${escapeHtml(timeRange(apt.pickup_time))}</div>
            <div class="pickup-card-location">Management Information System Office</div>
            <div class="pickup-card-actions">
                <button type="button" class="btn-outline btn-sm btn-reschedule" data-id="${escapeHtml(apt.id)}">Reschedule</button>
                <button type="button" class="btn-danger-outline btn-sm btn-cancel-pickup" data-id="${escapeHtml(apt.id)}">Cancel request</button>
            </div>
        </div>
    `).join('');

    listEl.querySelectorAll('.btn-reschedule').forEach(btn => {
        btn.addEventListener('click', () => {
            const apt = appointments.find(a => String(a.id) === btn.dataset.id);
            selectEl.value = apt.id;
            document.getElementById('selectedDate').value = toISODate(apt.pickupDate);
            document.getElementById('appointmentTimeSlot').value = apt.pickup_time || '10:00 AM';
            document.getElementById('selectedDate').focus();
        });
    });

    listEl.querySelectorAll('.btn-cancel-pickup').forEach(bindCancellation);
}

async function handleSchedulePickup(e) {
    e.preventDefault();

    const id = document.getElementById('appointmentRequestSelect').value;
    const pickupDate = document.getElementById('selectedDate').value;
    const pickupTime = document.getElementById('appointmentTimeSlot').value;
    if (!id || !pickupDate) {
        notify('Please select a request and a pickup date.');
        return;
    }

    try {
        await updateAppointment(id, { pickupDate, pickupTime });
        document.getElementById('appointmentForm').reset();
        notify('Pickup schedule saved!');
    } catch (err) {
        notify(err.message);
    }
}

// =========================================================
// HELPERS
// =========================================================

function setTodayDateDisplay() {
    const el = document.getElementById('currentDateDisplay');
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleDateString('en-US', {
        timeZone: 'Asia/Manila',
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    });
}

// Use the Manila calendar month for both the calendar and date inputs.
function calendarLimit() {
    const [year, month] = todayISODate().split('-').map(Number);
    return new Date(Date.UTC(year, month - 1 + CALENDAR_MONTHS, 0)).toISOString().slice(0, 10);
}

function setPickupDateBounds() {
    const todayStr = todayISODate();
    ['preferredPickupDate', 'selectedDate'].forEach(id => {
        const input = document.getElementById(id);
        input.min = todayStr;
        input.max = calendarLimit();
    });
}

function todayISODate() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
}

function earliestPickup(documentType) {
    let days = PROCESSING_DAYS[documentType];
    const d = new Date(`${todayISODate()}T00:00:00Z`);
    while (days > 0) {
        d.setUTCDate(d.getUTCDate() + 1);
        const iso = d.toISOString().slice(0, 10);
        if (!isWeekend(iso) && !HOLIDAY_DATES[iso]) days--;
    }
    return d.toISOString().slice(0, 10);
}

function pickupDateError(iso, documentType) {
    if (iso > calendarLimit()) return `Latest pickup date is ${formatReadableDate(calendarLimit())}.`;
    if (isWeekend(iso) || HOLIDAY_DATES[iso]) return 'Pickup is only available on non-holiday weekdays.';
    const earliest = earliestPickup(documentType);
    if (iso < earliest) return `Earliest pickup date is ${formatReadableDate(earliest)}.`;
    if ((availability[iso] || 0) >= MAX_BOOKINGS_PER_DAY) return 'That date is fully booked.';
    return '';
}

function isWeekend(dateString) {
    const [year, month, day] = dateString.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    return d.getDay() === 0 || d.getDay() === 6;
}

function getInitials(name) {
    const [surname, given] = name.split(',').map(part => part.trim());
    if (surname && given) return (given[0] + surname[0]).toUpperCase();
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'RT';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function padZero(num) {
    return String(num).padStart(2, '0');
}

function formatDocumentLabel(type) {
    const map = {
        transcript: 'Transcript of Records',
        diploma: 'Diploma',
        certificate: 'Certificate of Grades',
        clearance: 'Clearance',
        'good-moral': 'Certificate of Good Moral'
    };
    return map[type] || type || 'Document Request';
}

function formatRequestId(apt, index) {
    if (apt.requestId) return apt.requestId;
    const created = apt.createdAt || apt.created_at;
    const year = created ? new Date(created).getFullYear() : new Date().getFullYear();
    const rawId = apt._id || apt.id;
    const suffix = rawId
        ? String(rawId).slice(-4).toUpperCase()
        : String(1000 + index + 1);
    return `REQ-${year}-${suffix}`;
}

function getAppointmentStatus(apt) {
    if (apt.status) {
        const s = apt.status.toLowerCase();
        if (s.includes('cancel')) return 'Cancelled';
        if (s.includes('complete')) return 'Completed';
        if (s.includes('ready')) return 'Ready for Pickup';
        if (s.includes('process') || s.includes('pending')) return 'Processing';
    }

    // 'approved' requests are processing until the pickup date
    const pickup = toISODate(apt.pickupDate);
    return pickup && pickup <= todayISODate() ? 'Ready for Pickup' : 'Processing';
}

function formatShortDate(dateValue) {
    if (!dateValue) return '—';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return String(dateValue);
    return d.toLocaleDateString('en-US', {
        timeZone: 'Asia/Manila',
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
}

function toISODate(dateValue) {
    if (!dateValue) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(dateValue))) return String(dateValue);
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return String(dateValue).slice(0, 10);
    return d.toISOString().split('T')[0];
}

function formatReadableDate(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    return d.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    });
}

function escapeHtml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function closeCalendarPopover() {
    byId('calendarDayPopover').close();
}

function bookingMeter(count) {
    if (!count || count >= MAX_BOOKINGS_PER_DAY) return '';
    const nearlyFull = MAX_BOOKINGS_PER_DAY - count <= 2;
    return `<span class="meter${nearlyFull ? ' nearly-full' : ''}" aria-hidden="true">
                <i style="width:${100 * count / MAX_BOOKINGS_PER_DAY}%"></i>
            </span>`;
}

function hideDayHint() {
    byId('dayHint').hidden = true;
}

function calendarDayStatus(iso, today, firstPickup) {
    const count = availability[iso] || 0;
    const left = Math.max(0, MAX_BOOKINGS_PER_DAY - count);
    const holiday = HOLIDAY_DATES[iso];
    const badges = [];
    if (iso < today) badges.push({ label: 'Past date' });
    if (isWeekend(iso)) badges.push({ label: 'Weekend' });
    if (holiday) badges.push({ label: 'Holiday', tone: 'holiday' });

    // Full working days still open for viewing existing appointments.
    const open = badges.length === 0;
    const eligible = open && countsLoaded && left > 0 && iso >= firstPickup;
    if (countsLoaded && !left) badges.push({ label: 'Fully booked', tone: 'full' });
    else if (open && !countsLoaded) badges.push({ label: 'Availability unavailable' });
    else if (open && !eligible) badges.push({ label: 'New requests need one working day.' });
    else if (eligible && left <= 2) badges.push({ label: 'Almost full', tone: 'nearly-full' });

    return { badges, holiday, open, eligible, count, left };
}

function dayStatusMarkup({ badges, holiday }) {
    if (!badges.length) return '';
    const tags = badges.map(({ label, tone = '' }) =>
        `<span class="day-reason ${tone}">${escapeHtml(label)}</span>`
    ).join('');
    return `<div class="day-reasons">${tags}</div>${holiday ? `<p>${escapeHtml(holiday)}</p>` : ''}`;
}

function showDayHint(cell, { status, details }) {
    const hint = byId('dayHint');
    hint.innerHTML = `<strong>${formatReadableDate(cell.dataset.date)}</strong>
        ${dayStatusMarkup(status)}
        ${details.map(line => `<p>${escapeHtml(line)}</p>`).join('')}`;
    hint.hidden = false;
    const rect = cell.getBoundingClientRect();
    const left = rect.left + (rect.width - hint.offsetWidth) / 2;
    const below = rect.bottom + 8;
    const above = rect.top - hint.offsetHeight - 8;
    const top = above >= 8 ? above : below;
    hint.style.left = Math.max(8, Math.min(left, innerWidth - hint.offsetWidth - 8)) + 'px';
    hint.style.top = Math.max(8, Math.min(top, innerHeight - hint.offsetHeight - 8)) + 'px';
}

function showCalendarDayDetails(iso, events, status) {
    selectedCalendarISO = iso;
    const dialog = byId('calendarDayPopover');
    const { open, count, left, eligible } = status;
    dialog.innerHTML = `
        <div class="cal-popover-header">
            <h2 id="dayTitle">${formatReadableDate(iso)}</h2>
            <button class="cal-popover-close" aria-label="Close date details">×</button>
        </div>
        ${dayStatusMarkup(status)}
        ${open && countsLoaded ? `
            <div class="cal-popover-count"><strong>${count}</strong> / ${MAX_BOOKINGS_PER_DAY} Scheduled (${left} slot${left === 1 ? '' : 's'} remaining)</div>
            ${bookingMeter(count)}
            ${eligible ? '<p>Available for pickup</p>' : ''}` : ''}
        ${events.map(ev => `<p><strong>${escapeHtml(ev.label)}</strong><br>${escapeHtml(ev.time)} · ${escapeHtml(ev.status)}</p>`).join('')}
        ${eligible ? '<button class="btn-primary btn-full">Request for this date</button>' : ''}
    `;
    dialog.querySelector('.cal-popover-close').onclick = closeCalendarPopover;
    if (eligible) dialog.querySelector('.btn-primary').onclick = () => {
        switchView('requestView', 'Request Documents');
        requestedDate = iso;
    };
    dialog.showModal();
}

function updateMonthControls() {
    const current = todayISODate().slice(0, 7);
    // Include intervening months only as far back as the oldest recent pickup.
    const cursor = new Date(current + '-01T00:00:00Z');
    cursor.setUTCMonth(cursor.getUTCMonth() - HISTORY_MONTHS);
    const cutoff = cursor.toISOString().slice(0, 7);
    let first = current;
    for (const apt of appointments) {
        const month = apt.pickupDate.slice(0, 7);
        if (month >= cutoff && month < first) first = month;
    }
    const months = [];
    for (let i = -HISTORY_MONTHS; i < CALENDAR_MONTHS; i++) {
        const month = cursor.toISOString().slice(0, 7);
        if (month >= first) months.push(month);
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    if (!months.includes(calendarMonth)) calendarMonth = current;
    const index = months.indexOf(calendarMonth);
    function setTarget(button, target) {
        button.disabled = !target;
        button.onclick = target ? () => {
            calendarMonth = target;
            closeCalendarPopover();
            renderHomeCalendar();
        } : null;
    }
    setTarget(byId('calPrevMonth'), months[index - 1]);
    setTarget(byId('calNextMonth'), months[index + 1]);
}

function renderHomeCalendar() {
    hideDayHint();
    const gridEl = document.getElementById('homeCalendarGrid');
    const monthLabelEl = document.getElementById('calMonthYear');
    if (!gridEl || !monthLabelEl) return;

    updateMonthControls();
    const calendarDate = new Date(calendarMonth + '-01T12:00:00');
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    monthLabelEl.textContent = new Date(year, month, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric'
    });

    const pickupsByDate = {};
    const historical = calendarMonth < todayISODate().slice(0, 7);
    appointments.forEach(apt => {
        const dateStr = toISODate(apt.pickupDate);
        if (!dateStr.startsWith(calendarMonth)) return;
        const status = getAppointmentStatus(apt);
        if (!historical && status === 'Cancelled') return;
        (pickupsByDate[dateStr] ||= []).push({
            label: formatDocumentLabel(apt.documentType),
            time: timeRange(apt.pickup_time),
            status,
            isReady: status === 'Ready for Pickup'
        });
    });

    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstPickup = Object.keys(PROCESSING_DAYS).map(earliestPickup).sort()[0];
    const dayInfo = {};
    const todayISO = todayISODate();

    let html = '';

    for (let i = 0; i < firstDayIndex; i++) {
        html += '<div class="calendar-day empty"></div>';
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const monthStr = String(month + 1).padStart(2, '0');
        const dayStr = String(day).padStart(2, '0');
        const currentISO = `${year}-${monthStr}-${dayStr}`;

        const dayEvents = pickupsByDate[currentISO] || [];
        const isChosenInRequest = dayEvents.length > 0;
        const status = calendarDayStatus(currentISO, todayISO, firstPickup);
        const { holiday: holidayName, open, count, left, badges } = status;
        const isFullyBooked = left === 0;
        const cancelled = isChosenInRequest && dayEvents.every(ev => ev.status === 'Cancelled');
        const hasReady = isChosenInRequest && !isFullyBooked && dayEvents.some(ev => ev.isReady);

        const interactive = open || tapCalendar.matches;
        const classes = ['calendar-day'];
        if (!open) classes.push('closed');
        if (interactive) classes.push('clickable-day');
        if (!tapCalendar.matches && (badges.length || count > 0 || isChosenInRequest)) classes.push('has-hint');
        if (currentISO === todayISO) classes.push('today');
        if (selectedCalendarISO === currentISO) classes.push('selected-day');

        // Holidays automatically render yellow; request states render when chosen in a request
        if (isFullyBooked) {
            classes.push('fully-booked'); // Red
        } else if (holidayName) {
            classes.push('holiday-day'); // Yellow automatically on holidays
        } else if (cancelled) {
            classes.push('cancelled-day');
        } else if (isChosenInRequest && hasReady) {
            classes.push('ready-pickup'); // Green
        } else if (isChosenInRequest) {
            classes.push('has-pickup'); // Blue
        }

        const label = holidayName || (cancelled ? 'Cancelled' : dayEvents.length > 1 ? `${dayEvents.length} requests` : dayEvents[0]?.label);
        const capacity = open && countsLoaded ? (left ? `${left} left` : 'Full') : '';
        const details = open ? [
            countsLoaded && count > 0 ? `${count} / ${MAX_BOOKINGS_PER_DAY} booked · ${left} left` : capacity,
            label,
            dayEvents.length === 1 && dayEvents[0].time
        ].filter(Boolean) : dayEvents.map(ev => `${ev.label} · ${ev.time} · ${ev.status}`);
        dayInfo[currentISO] = { status, details };
        const description = [formatReadableDate(currentISO), ...badges.map(b => b.label), holidayName, ...details]
            .filter(Boolean).join('\n');
        const tag = interactive ? 'button' : 'div';
        html += `
            <${tag} ${interactive ? 'type="button" aria-haspopup="dialog"' : 'tabindex="0" role="group"'} class="${classes.join(' ')}"
                    data-date="${currentISO}" aria-label="${escapeHtml(description)}">
                <span class="calendar-day-number">${day}</span>
                ${label ? `<span class="cal-event-pill">${escapeHtml(label)}</span>` : ''}
                ${capacity ? `<span class="capacity">${capacity}</span>
                    ${bookingMeter(count)}` : ''}
            </${tag}>
        `;
    }

    gridEl.innerHTML = html;

    gridEl.querySelectorAll('.has-hint').forEach(cell => {
        const preview = () => showDayHint(cell, dayInfo[cell.dataset.date]);
        cell.onpointerenter = event => {
            if (event.pointerType !== 'touch') preview();
        };
        cell.onpointerleave = event => {
            if (event.pointerType !== 'touch') hideDayHint();
        };
        cell.onfocus = () => {
            if (cell.matches('.closed, :focus-visible')) preview();
        };
        cell.onblur = hideDayHint;
        cell.onpointerdown = event => {
            if (event.pointerType === 'touch' && cell.classList.contains('closed')) preview();
        };
    });

    gridEl.querySelectorAll('.clickable-day').forEach(dayEl => {
        dayEl.addEventListener('click', (e) => {
            e.stopPropagation();
            hideDayHint();
            const isoDate = dayEl.dataset.date;
            gridEl.querySelectorAll('.calendar-day.selected-day').forEach(el => {
                el.classList.remove('selected-day');
            });
            dayEl.classList.add('selected-day');
            showCalendarDayDetails(isoDate, pickupsByDate[isoDate] || [], dayInfo[isoDate].status);
        });
    });
}

const NOTIFICATION_PREFIX = 'rtu-updates:';

function notificationCutoff() {
    const date = new Date(todayISODate() + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - 30);
    return date.toISOString().slice(0, 10);
}

// Keep the last known appointment states so expired notices aren't recreated.
function expireNotifications() {
    const cutoff = notificationCutoff();
    for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(NOTIFICATION_PREFIX)) continue;
        try {
            const state = JSON.parse(localStorage.getItem(key));
            if (!Array.isArray(state?.log)) continue;
            const recent = state.log.filter(item => item.date > cutoff);
            if (recent.length === state.log.length) continue;
            state.log = recent;
            if (currentUser && key === NOTIFICATION_PREFIX + currentUser.studentNumber) {
                displayNotifications(key, state);
            } else {
                localStorage.setItem(key, JSON.stringify(state));
            }
        } catch (error) {
            console.warn('Could not expire stored notifications.', error);
        }
    }
}

// The API only returns the latest schedule. Compare with this browser's
// previous snapshot to record changes, including moves back to an old slot.
function renderNotifications() {
    const key = NOTIFICATION_PREFIX + currentUser.studentNumber;
    const cutoff = notificationCutoff();
    let state;
    try {
        state = JSON.parse(localStorage.getItem(key));
    } catch {
        state = null;
    }
    const { previous = {}, full = [] } = state || {};
    const log = (state?.log || []).filter(item => item.date > cutoff);
    const snapshot = {};
    const today = todayISODate();
    const tomorrow = new Date(today + 'T00:00:00Z');
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    const tomorrowISO = tomorrow.toISOString().slice(0, 10);
    const add = (title, detail) => log.unshift({title, detail, date: today, read: false});
    const fullDates = countsLoaded
        ? Object.keys(availability).filter(date => availability[date] >= MAX_BOOKINGS_PER_DAY)
        : full;
    fullDates.filter(date => !full.includes(date)).forEach(date => add('Fully booked', formatReadableDate(date)));

    for (const apt of [...appointments].reverse()) {
        const { id, documentType, pickupDate, pickup_time } = apt;
        const status = getAppointmentStatus(apt);
        const schedule = pickupDate + ' ' + pickup_time;
        const old = previous[id];
        const moved = old && old.schedule !== schedule;
        const detail = `${documentType} · ${formatShortDate(pickupDate)} · ${timeRange(pickup_time)}`;
        const reminder = pickupDate === tomorrowISO && status === 'Processing';
        if (pickupDate <= cutoff && !moved && (!old || old.status === status)) continue;
        snapshot[id] = { status, schedule, reminder };
        if (status === 'Cancelled' || status === 'Completed') {
            if (old?.status !== status) add('Request ' + status.toLowerCase(), detail);
            continue;
        }
        const ready = status === 'Ready for Pickup' && old?.status !== status;
        if (!old || ready) {
            add('Pickup checklist', `${documentType} · Pay PHP 50 at the cashier. Bring your receipt, student ID and request reference to MISO.`);
        }
        if (!old) add('Request approved', detail);
        if (moved) add('Pickup rescheduled', detail);
        if (reminder && (!old?.reminder || moved)) add('Pickup tomorrow', detail);
        if (ready) add('Ready for pickup', detail);
    }
    log.splice(100);
    displayNotifications(key, { log, previous: snapshot, full: fullDates });
}

function displayNotifications(key, stateToSave) {
    const { log } = stateToSave;
    byId('updates').innerHTML = log.map(item => `
        <article class="${item.read ? '' : 'new'}">
            <button class="icon-button read-one" type="button"
                    aria-label="Mark as read, ${escapeHtml(item.title)}" title="Mark as read">
                <svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="M5 12L10 17L19 7"/></svg>
            </button>
            <time>${escapeHtml(formatShortDate(item.date))}</time>
            <strong>${escapeHtml(item.title)}</strong>
            <p>${escapeHtml(item.detail)}</p>
        </article>`).join('') || '<p class="empty-state">No notifications yet.</p>';
    const checks = byId('updates').querySelectorAll('.read-one');
    function markRead(button, index) {
        log[index].read = true;
        button.disabled = true;
        button.title = button.ariaLabel = 'Read';
        button.closest('article').classList.remove('new');
    }
    checks.forEach((button, index) => {
        if (log[index].read) markRead(button, index);
        button.onclick = () => {
            markRead(button, index);
            saveNotifications(key, stateToSave);
        };
    });
    byId('markRead').onclick = () => {
        checks.forEach(markRead);
        saveNotifications(key, stateToSave);
    };
    saveNotifications(key, stateToSave);
}

function saveNotifications(key, state) {
    const { log } = state;
    try {
        localStorage.setItem(key, JSON.stringify(state));
    } catch {
        notify('Could not save notification history on this device.');
    }
    const unread = log.filter(item => !item.read).length;
    byId('unread').hidden = !unread;
    byId('unread').textContent = unread;
    byId('bell').ariaLabel = unread ? `Notifications, ${unread} unread` : 'Notifications';
    byId('markRead').disabled = !unread;
}
