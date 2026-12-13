const API_URL = 'https://websys-final-project.onrender.com/api';
const LOCAL_META_KEY = 'rtu_appointment_meta';
const MAX_BOOKINGS_PER_DAY = 10;
const MAX_LOGIN_ATTEMPTS = 3;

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
let calendarDate = new Date();
let selectedCalendarISO = null;
let failedLoginAttempts = 0;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    setTodayDateDisplay();
    setMinDateInputs();
    initEventListeners();
    checkAuth();
    renderHomeCalendar();
});

function initEventListeners() {
    // Auth
    document.getElementById('loginForm')?.addEventListener('submit', handleLogin);
    document.getElementById('logoutBtn')?.addEventListener('click', handleLogout);
    document.getElementById('exitBtn')?.addEventListener('click', () => {
        document.getElementById('loginForm')?.reset();
        clearLoginError();
    });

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
        card.addEventListener('click', () => openRequestWizard(card));
    });

    // Wizard navigation
    document.getElementById('backToCatalogBtn')?.addEventListener('click', showDocumentCatalog);
    document.getElementById('step1BackBtn')?.addEventListener('click', showDocumentCatalog);
    document.getElementById('step1NextBtn')?.addEventListener('click', handleStep1Next);
    document.getElementById('step2BackBtn')?.addEventListener('click', () => goToWizardStep(1));
    document.getElementById('step2NextBtn')?.addEventListener('click', handleStep2Next);
    document.getElementById('step3BackBtn')?.addEventListener('click', () => goToWizardStep(2));

    // Step 3 submit -> POST /api/appointments
    document.getElementById('documentRequestForm')?.addEventListener('submit', handleRequestSubmit);

    // My Requests filters
    document.getElementById('requestStatusFilter')?.addEventListener('change', renderRequestsTable);
    document.getElementById('requestSearchInput')?.addEventListener('input', renderRequestsTable);

    // Appointments pickup scheduler form
    document.getElementById('appointmentForm')?.addEventListener('submit', handleSchedulePickup);

    // Home Calendar navigation
    const prevMonthBtn = document.getElementById('calPrevMonth');
    const nextMonthBtn = document.getElementById('calNextMonth');
    if (prevMonthBtn && nextMonthBtn) {
        prevMonthBtn.addEventListener('click', () => {
            calendarDate.setMonth(calendarDate.getMonth() - 1);
            closeCalendarPopover();
            renderHomeCalendar();
        });
        nextMonthBtn.addEventListener('click', () => {
            calendarDate.setMonth(calendarDate.getMonth() + 1);
            closeCalendarPopover();
            renderHomeCalendar();
        });
    }

    // Close calendar popover when clicking outside or pressing Escape
    document.addEventListener('click', (e) => {
        const popover = document.getElementById('calendarDayPopover');
        if (!popover || !popover.classList.contains('open')) return;
        if (!e.target.closest('.calendar-day') && !e.target.closest('#calendarDayPopover')) {
            closeCalendarPopover();
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeCalendarPopover();
        }
    });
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
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('sessionId');
    currentUser = null;
    appointments = [];
    selectedCalendarISO = null;
    closeCalendarPopover();
    renderDashboardStats();
    renderHomeCalendar();
    document.getElementById('loginForm')?.reset();

    const errorEl = document.getElementById('loginError');
    if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.add('show');
    }

    if (document.getElementById('loginScreen')) {
        showScreen('loginScreen');
    } else if (document.getElementById('bookingScreen')) {
        window.location.replace('index.html');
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
    submitBtn.disabled = true;
    submitBtn.textContent = 'Logging in...';

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentNumber, password })
        });

        const data = await response.json();

        if (response.ok) {
            failedLoginAttempts = 0;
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
            switchView('homeView', 'Home Page');
            loadUserData();
        } else {
            failedLoginAttempts += 1;
            const message = data.message || 'Invalid credentials';
            errorEl.textContent = `${message} (${failedLoginAttempts}/${MAX_LOGIN_ATTEMPTS})`;
            errorEl.classList.add('show');

            if (failedLoginAttempts >= MAX_LOGIN_ATTEMPTS) {
                alert('Too many failed login attempts. Please visit the Management Information System Office (MISO) for password reset assistance.');
            }
        }
    } catch (error) {
        errorEl.textContent = 'Connection error. Please try again.';
        errorEl.classList.add('show');
    } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Login';
    }
}

function handleLogout() {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('sessionId');
    currentUser = null;
    appointments = [];
    selectedCalendarISO = null;
    closeCalendarPopover();
    renderDashboardStats();
    renderHomeCalendar();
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
    document.getElementById('welcomeUserName').textContent = fullName;
    document.getElementById('sidebarAvatar').textContent = initials;
    document.getElementById('topbarAvatar').textContent = initials;

    loadAppointments();
}

function switchView(viewId, breadcrumbText) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const targetView = document.getElementById(viewId);
    if (targetView) targetView.classList.add('active');

    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.toggle('active', item.dataset.view === viewId);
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
        days: card.dataset.docDays,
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
    goToWizardStep(1);
}

function showDocumentCatalog() {
    document.getElementById('requestWizard').classList.remove('active');
    document.getElementById('documentCatalog').classList.add('active');
    selectedDoc = null;
}

function goToWizardStep(step) {
    currentStep = step;

    document.querySelectorAll('.wizard-step').forEach((el, idx) => {
        el.classList.toggle('active', idx + 1 === step);
    });

    document.querySelectorAll('.stepper .step-item').forEach(el => {
        const itemStep = Number(el.dataset.step);
        el.classList.toggle('active', itemStep === step);
        el.classList.toggle('completed', itemStep < step);
    });
}

function handleStep1Next() {
    const purpose = document.getElementById('purpose').value.trim();
    if (!purpose) {
        alert('Please enter the purpose of your document request.');
        document.getElementById('purpose').focus();
        return;
    }
    goToWizardStep(2);
}

function handleStep2Next() {
    const pickupDate = document.getElementById('preferredPickupDate').value;
    const timeSlot = document.getElementById('preferredTimeSlot').value;

    if (!pickupDate) {
        alert('Please select a preferred pickup date.');
        document.getElementById('preferredPickupDate').focus();
        return;
    }

    if (isWeekend(pickupDate)) {
        alert('Pickup is only available on weekdays (Monday to Friday). Please choose another date.');
        return;
    }

    if (HOLIDAY_DATES[pickupDate]) {
        alert(`${pickupDate} is a holiday (${HOLIDAY_DATES[pickupDate]}) and is not available. Please choose another date.`);
        return;
    }

    const fullName = currentUser.fullName || currentUser.studentNumber;
    const purpose = document.getElementById('purpose').value.trim();

    document.getElementById('reviewStudent').textContent = `${fullName} - ${currentUser.studentNumber}`;
    document.getElementById('reviewPurpose').textContent = purpose;
    document.getElementById('reviewPickup').textContent = `${pickupDate} - ${timeSlot}`;
    document.getElementById('reviewLocation').textContent = 'Management Information System Office (MISO)';
    document.getElementById('reviewAmount').textContent = `PHP ${selectedDoc.fee.toFixed(2)}`;

    goToWizardStep(3);
}

// Calls existing POST /api/appointments with exact payload and updates UI immediately
async function handleRequestSubmit(e) {
    e.preventDefault();

    const pickupDate = document.getElementById('preferredPickupDate').value;
    const timeSlot = document.getElementById('preferredTimeSlot').value;
    const documentType = document.getElementById('documentType').value;
    const purpose = document.getElementById('purpose').value.trim();

    if (!pickupDate || !documentType || !purpose) {
        alert('Please complete all required fields.');
        return;
    }

    const appointmentData = {
        studentNumber: currentUser.studentNumber,
        pickupDate: pickupDate,
        documentType: documentType,
        purpose: purpose
    };

    const confirmBtn = document.getElementById('confirmRequestBtn');
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Submitting...';

    try {
        const response = await fetch(`${API_URL}/appointments`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(appointmentData)
        });

        if (response.status === 401) {
            forceSessionLogout();
            return;
        }

        const data = await response.json();

        if (response.ok) {
            const created = data.appointment || data;
            const newApt = normalizeAppointment({
                _id: created._id || created.id || `temp-${Date.now()}`,
                studentNumber: currentUser.studentNumber,
                documentType,
                pickupDate,
                purpose,
                status: created.status || 'Processing',
                createdAt: created.createdAt || new Date().toISOString()
            });

            const key = getAppointmentKey(newApt);
            saveAppointmentMeta(key, { timeSlot, scheduledDate: pickupDate, cancelled: false });

            // Render immediately without waiting for a blocking GET refresh
            appointments.unshift(newApt);
            renderDashboardStats();
            renderHomeCalendar();
            renderRequestsTable();
            renderAppointmentsView();

            document.getElementById('documentRequestForm').reset();
            showDocumentCatalog();
            switchView('myRequestsView', 'My Requests');

            // Sync with server silently in the background
            loadAppointments();
        } else {
            alert(data.message || 'Failed to book appointment');
        }
    } catch (error) {
        alert('Connection error. Please try again.');
    } finally {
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

async function loadAppointments() {
    if (!currentUser || !currentUser.studentNumber) return;

    try {
        const response = await fetch(`${API_URL}/appointments/${encodeURIComponent(currentUser.studentNumber)}`, {
            headers: getAuthHeaders()
        });

        if (response.status === 401) {
            forceSessionLogout();
            return;
        }

        const data = await response.json();
        const fetched = Array.isArray(data) ? data : (data.appointments || []);
        const metaMap = getAppointmentMetaMap();

        appointments = fetched
            .map(normalizeAppointment)
            .filter(apt => !apt.studentNumber || String(apt.studentNumber) === String(currentUser.studentNumber))
            .map(apt => {
                const meta = metaMap[getAppointmentKey(apt)];
                if (meta && meta.status === 'Cancelled') {
                    return { ...apt, status: 'Cancelled' };
                }
                return apt;
            });

        renderDashboardStats();
        renderHomeCalendar();
        renderRequestsTable();
        renderAppointmentsView();
    } catch (error) {
        console.error('Failed to load appointments:', error);
    }
}

function renderDashboardStats() {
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
                    <button type="button" class="row-chevron-btn" aria-label="Toggle request details">&rsaquo;</button>
                </td>
            </tr>
            <tr id="${detailRowId}" class="request-detail-row">
                <td colspan="4">
                    <div class="request-detail-box">
                        <div><strong>Purpose:</strong> ${escapeHtml(apt.purpose || '—')}</div>
                        <div><strong>Pickup Date:</strong> ${escapeHtml(pickupLabel)}</div>
                        <div><strong>Location:</strong> Management Information System Office (MISO)</div>
                        ${canCancel ? `
                            <div>
                                <button type="button"
                                        class="btn-danger-outline btn-sm btn-cancel-request"
                                        data-id="${escapeHtml(String(aptId))}"
                                        data-index="${originalIdx}">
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
                row.classList.toggle('expanded');
            }
        });
    });

    tbody.querySelectorAll('.btn-cancel-request').forEach(btn => {
        btn.addEventListener('click', async (event) => {
            event.stopPropagation();
            const id = btn.dataset.id;
            const idx = Number(btn.dataset.index);
            const apt = appointments[idx];
            if (!apt) return;

            if (!confirm('Cancel this document request?')) return;

            btn.disabled = true;
            btn.textContent = 'Cancelling...';

            try {
                if (id && !String(id).startsWith('temp-')) {
                    const patchResponse = await fetch(`${API_URL}/appointments/${encodeURIComponent(id)}`, {
                        method: 'PATCH',
                        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
                        body: JSON.stringify({ status: 'Cancelled' })
                    });

                    if (patchResponse.status === 401) {
                        forceSessionLogout();
                        return;
                    }

                    if (!patchResponse.ok) {
                        const errData = await patchResponse.json().catch(() => ({}));
                        throw new Error(errData.message || 'Failed to cancel request on server.');
                    }
                }

                apt.status = 'Cancelled';
                saveAppointmentMeta(getAppointmentKey(apt), { cancelled: true, status: 'Cancelled' });

                renderDashboardStats();
                renderRequestsTable();
                renderAppointmentsView();
                renderHomeCalendar();
            } catch (err) {
                alert(err.message || 'Could not reach server to cancel request.');
                btn.disabled = false;
                btn.textContent = 'Cancel Request';
            }
        });
    });
}

function renderAppointmentsView() {
    const selectEl = document.getElementById('appointmentRequestSelect');
    const listEl = document.getElementById('appointmentsList');
    const metaMap = getAppointmentMetaMap();

    selectEl.innerHTML = '<option value="">Select request</option>';
    appointments.forEach((apt, idx) => {
        const key = getAppointmentKey(apt);
        const reqId = formatRequestId(apt, idx);
        const docLabel = formatDocumentLabel(apt.documentType || apt.document_type);
        const option = document.createElement('option');
        option.value = key;
        option.textContent = `${docLabel} (${reqId})`;
        selectEl.appendChild(option);
    });

    const activePickups = appointments.filter(apt => {
        const meta = metaMap[getAppointmentKey(apt)];
        return !meta || !meta.cancelled;
    });

    if (activePickups.length === 0) {
        listEl.innerHTML = '<p class="empty-state">No scheduled pickups yet. Request a document to book a slot.</p>';
        return;
    }

    listEl.innerHTML = activePickups.map(apt => {
        const key = getAppointmentKey(apt);
        const meta = metaMap[key] || {};
        const docLabel = formatDocumentLabel(apt.documentType || apt.document_type);
        const dateStr = meta.scheduledDate || toISODate(apt.pickupDate || apt.pickup_date);
        const timeStr = meta.timeSlot || '10:00 AM';

        return `
            <div class="pickup-card" data-key="${escapeHtml(key)}">
                <div class="pickup-card-header">
                    <h3>${escapeHtml(docLabel)}</h3>
                </div>
                <div class="pickup-card-meta">${escapeHtml(dateStr)} &bull; ${escapeHtml(timeStr)}</div>
                <div class="pickup-card-location">Management Information System Office</div>
                <div class="pickup-card-actions">
                    <button type="button" class="btn-outline btn-sm btn-reschedule" data-key="${escapeHtml(key)}">
                        Reschedule
                    </button>
                    <button type="button" class="btn-danger-outline btn-sm btn-cancel-pickup" data-key="${escapeHtml(key)}">
                        Cancel pickup
                    </button>
                </div>
            </div>
        `;
    }).join('');

    listEl.querySelectorAll('.btn-reschedule').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.key;
            const meta = getAppointmentMetaMap()[key] || {};
            const apt = appointments.find(a => getAppointmentKey(a) === key);

            selectEl.value = key;
            document.getElementById('selectedDate').value = meta.scheduledDate || (apt ? toISODate(apt.pickupDate || apt.pickup_date) : '');
            document.getElementById('appointmentTimeSlot').value = meta.timeSlot || '10:00 AM';
            document.getElementById('selectedDate').focus();
        });
    });

    listEl.querySelectorAll('.btn-cancel-pickup').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.key;
            if (!confirm('Remove this pickup schedule from your list?')) return;
            saveAppointmentMeta(key, { cancelled: true });
            renderAppointmentsView();
            renderHomeCalendar();
        });
    });
}

function handleSchedulePickup(e) {
    e.preventDefault();

    const key = document.getElementById('appointmentRequestSelect').value;
    const pickupDate = document.getElementById('selectedDate').value;
    const timeSlot = document.getElementById('appointmentTimeSlot').value;

    if (!key) {
        alert('Please select a document request.');
        return;
    }

    if (!pickupDate) {
        alert('Please select a pickup date.');
        return;
    }

    if (isWeekend(pickupDate)) {
        alert('Pickup is only available on weekdays (Monday to Friday).');
        return;
    }

    saveAppointmentMeta(key, {
        scheduledDate: pickupDate,
        timeSlot: timeSlot,
        cancelled: false
    });

    alert('Pickup schedule saved!');
    document.getElementById('appointmentForm').reset();
    document.getElementById('appointmentTimeSlot').value = '10:00 AM';
    renderAppointmentsView();
    renderHomeCalendar();
}

// =========================================================
// HELPERS
// =========================================================

function setTodayDateDisplay() {
    const el = document.getElementById('currentDateDisplay');
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric'
    });
}

function setMinDateInputs() {
    const todayStr = new Date().toISOString().split('T')[0];
    ['preferredPickupDate', 'selectedDate'].forEach(id => {
        const input = document.getElementById(id);
        if (input) input.min = todayStr;
    });
}

function isWeekend(dateString) {
    const [year, month, day] = dateString.split('-').map(Number);
    const d = new Date(year, month - 1, day);
    return d.getDay() === 0 || d.getDay() === 6;
}

function getInitials(name) {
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

    const pickupVal = apt.pickupDate || apt.pickup_date;
    if (pickupVal) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const pickup = new Date(pickupVal);
        pickup.setHours(0, 0, 0, 0);

        if (pickup < today) return 'Completed';
        if (pickup.getTime() === today.getTime()) return 'Ready for Pickup';
    }

    return 'Processing';
}

function formatShortDate(dateValue) {
    if (!dateValue) return '—';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return String(dateValue);
    return d.toLocaleDateString('en-US', {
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

function getAppointmentKey(apt) {
    const docType = apt.documentType || apt.document_type || '';
    const dateVal = apt.pickupDate || apt.pickup_date || '';
    if (apt._id) return String(apt._id);
    if (apt.id) return String(apt.id);
    return `${docType}|${toISODate(dateVal)}|${apt.purpose || ''}`;
}

function getAppointmentMetaMap() {
    try {
        return JSON.parse(localStorage.getItem(LOCAL_META_KEY)) || {};
    } catch {
        return {};
    }
}

function saveAppointmentMeta(key, updates) {
    const map = getAppointmentMetaMap();
    map[key] = { ...(map[key] || {}), ...updates };
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(map));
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
    const popover = document.getElementById('calendarDayPopover');
    if (popover) {
        popover.classList.remove('open');
    }
}

function showCalendarDayDetails(isoDate, dayEl, dayEvents) {
    selectedCalendarISO = isoDate;

    const count = dayEvents.length;
    const remaining = Math.max(0, MAX_BOOKINGS_PER_DAY - count);
    const pct = Math.min(100, Math.round((count / MAX_BOOKINGS_PER_DAY) * 100));
    const holidayName = HOLIDAY_DATES[isoDate] || '';
    const isHoliday = Boolean(holidayName);
    const isWeekendDay = isWeekend(isoDate);
    const isUnavailable = isHoliday || isWeekendDay;
    const readableDate = formatReadableDate(isoDate);
    const isFull = count >= MAX_BOOKINGS_PER_DAY;

    let availabilityLabel;
    let badgeClass;

    if (isHoliday) {
        availabilityLabel = 'Not Available • Holiday';
        badgeClass = 'unavailable';
    } else if (isWeekendDay) {
        availabilityLabel = 'Not Available • Weekend';
        badgeClass = 'unavailable';
    } else if (isFull) {
        availabilityLabel = 'Fully Booked';
        badgeClass = 'full';
    } else {
        availabilityLabel = `Available • ${remaining} slot${remaining === 1 ? '' : 's'} remaining`;
        badgeClass = 'available';
    }

    const summaryEl = document.getElementById('calendarDaySummary');
    if (summaryEl) {
        if (isUnavailable) {
            const reason = isHoliday ? `Holiday (${holidayName})` : 'Weekend';
            summaryEl.textContent = `Selected Date: ${readableDate} — Not Available (${reason})`;
        } else {
            const firstTime = dayEvents[0] ? ` (${dayEvents[0].time})` : '';
            const firstLabel = dayEvents[0] ? ` • ${dayEvents[0].label}${firstTime}` : '';
            summaryEl.textContent =
                `Selected Date: ${readableDate} — ${count} / ${MAX_BOOKINGS_PER_DAY} Bookings Scheduled (${remaining} slots available)${firstLabel}`;
        }
    }

    const popover = document.getElementById('calendarDayPopover');
    if (!popover || !dayEl) return;

    const itemsHtml = dayEvents.length > 0
        ? `<ul class="cal-popover-list">${dayEvents.map(ev =>
            `<li><span class="cal-popover-dot"></span>${escapeHtml(ev.label)} <span class="cal-popover-time">(${escapeHtml(ev.time)})</span></li>`
        ).join('')}</ul>`
        : '';

    const holidayHtml = holidayName
        ? `<div class="cal-popover-holiday">Holiday: ${escapeHtml(holidayName)}</div>`
        : '';

    popover.innerHTML = `
        <div class="cal-popover-header">
            <strong>${escapeHtml(readableDate)}</strong>
            <button type="button" class="cal-popover-close" aria-label="Close date details">&times;</button>
        </div>
        <div class="cal-popover-count">
            <strong>${count}</strong> / ${MAX_BOOKINGS_PER_DAY} Scheduled (${isUnavailable ? 0 : remaining} slots remaining)
        </div>
        <div class="cal-popover-bar">
            <div class="cal-popover-bar-fill ${isFull || isUnavailable ? 'full' : ''}" style="width: ${isUnavailable ? 100 : pct}%;"></div>
        </div>
        <div class="cal-popover-badge ${badgeClass}">
            ${escapeHtml(availabilityLabel)}
        </div>
        ${holidayHtml}
        ${itemsHtml}
    `;

    const cardEl = document.querySelector('.dashboard-calendar-card');
    if (cardEl) {
        const cardRect = cardEl.getBoundingClientRect();
        const dayRect = dayEl.getBoundingClientRect();

        popover.classList.add('open');

        const popoverWidth = popover.offsetWidth || 280;
        let left = dayRect.left - cardRect.left + (dayRect.width / 2) - (popoverWidth / 2);
        left = Math.max(12, Math.min(left, cardRect.width - popoverWidth - 12));

        const top = dayRect.bottom - cardRect.top + 8;
        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`;
    }

    const closeBtn = popover.querySelector('.cal-popover-close');
    if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            closeCalendarPopover();
        });
    }
}

function renderHomeCalendar() {
    const gridEl = document.getElementById('homeCalendarGrid');
    const monthLabelEl = document.getElementById('calMonthYear');
    if (!gridEl || !monthLabelEl) return;

    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();

    monthLabelEl.textContent = new Date(year, month, 1).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric'
    });

    // Track dates chosen in document requests (and active pickup schedules)
    const metaMap = getAppointmentMetaMap();
    const pickupsByDate = {};
    const requestedDates = new Set();

    appointments.forEach(apt => {
        const key = getAppointmentKey(apt);
        const meta = metaMap[key] || {};

        const reqDateStr = toISODate(apt.pickupDate || apt.pickup_date);
        if (reqDateStr) {
            requestedDates.add(reqDateStr);
        }

        if (meta.cancelled || getAppointmentStatus(apt) === 'Cancelled') return;

        const dateStr = meta.scheduledDate || reqDateStr;
        if (!dateStr) return;

        requestedDates.add(dateStr);

        const status = getAppointmentStatus(apt);
        const isReady = status === 'Ready for Pickup';

        if (!pickupsByDate[dateStr]) {
            pickupsByDate[dateStr] = [];
        }

        pickupsByDate[dateStr].push({
            label: formatDocumentLabel(apt.documentType || apt.document_type),
            time: meta.timeSlot || '10:00 AM',
            status,
            isReady
        });
    });

    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayISO = toISODate(new Date());

    let html = '';

    for (let i = 0; i < firstDayIndex; i++) {
        html += '<div class="calendar-day empty"></div>';
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const monthStr = String(month + 1).padStart(2, '0');
        const dayStr = String(day).padStart(2, '0');
        const currentISO = `${year}-${monthStr}-${dayStr}`;

        const dayEvents = pickupsByDate[currentISO] || [];
        const isChosenInRequest = requestedDates.has(currentISO);
        const holidayName = HOLIDAY_DATES[currentISO] || '';
        const isFullyBooked = isChosenInRequest && dayEvents.length >= MAX_BOOKINGS_PER_DAY;
        const hasReady = isChosenInRequest && !isFullyBooked && dayEvents.some(ev => ev.isReady);

        const classes = ['calendar-day', 'clickable-day'];
        if (currentISO === todayISO) classes.push('today');
        if (selectedCalendarISO === currentISO) classes.push('selected-day');

        // Holidays automatically render yellow; request states render when chosen in a request
        if (isFullyBooked) {
            classes.push('fully-booked'); // Red
        } else if (holidayName) {
            classes.push('holiday-day'); // Yellow automatically on holidays
        } else if (isChosenInRequest && hasReady) {
            classes.push('ready-pickup'); // Green
        } else if (isChosenInRequest) {
            classes.push('has-pickup'); // Blue
        }

        let eventsHtml = '';

        if (holidayName) {
            eventsHtml += `
                <div class="cal-event-pill holiday" title="${escapeHtml(holidayName)}">
                    ${escapeHtml(holidayName)}
                </div>
            `;
        }

        if (isChosenInRequest && dayEvents.length > 0) {
            eventsHtml += dayEvents.map(ev => {
                const pillClass = isFullyBooked ? 'full' : (holidayName ? 'holiday' : (ev.isReady ? 'ready' : ''));
                return `
                    <div class="cal-event-pill ${pillClass}"
                         title="${escapeHtml(ev.label)} (${escapeHtml(ev.time)}) - ${escapeHtml(ev.status)}">
                        ${escapeHtml(ev.label)}
                    </div>
                `;
            }).join('');
        }

        html += `
            <div class="${classes.join(' ')}" data-date="${currentISO}">
                <span class="calendar-day-number">${day}</span>
                ${eventsHtml}
            </div>
        `;
    }

    gridEl.innerHTML = html;

    gridEl.querySelectorAll('.calendar-day[data-date]').forEach(dayEl => {
        dayEl.addEventListener('click', (e) => {
            e.stopPropagation();
            const isoDate = dayEl.dataset.date;
            gridEl.querySelectorAll('.calendar-day.selected-day').forEach(el => {
                el.classList.remove('selected-day');
            });
            dayEl.classList.add('selected-day');
            showCalendarDayDetails(isoDate, dayEl, pickupsByDate[isoDate] || []);
        });
    });
}
