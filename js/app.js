const API_URL = 'https://websys-final-project.onrender.com/api';
const LOCAL_META_KEY = 'rtu_appointment_meta';

// State
let currentUser = null;
let appointments = [];
let selectedDoc = null;
let currentStep = 1;
let calendarDate = new Date();

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    setTodayDateDisplay();
    setMinDateInputs();
    initEventListeners();
    checkAuth();
});

function initEventListeners() {
    // Auth
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    document.getElementById('logoutBtn').addEventListener('click', handleLogout);
    document.getElementById('exitBtn').addEventListener('click', () => {
        document.getElementById('loginForm').reset();
        clearLoginError();
    });

    // Clear login error when typing
    ['studentNumber', 'password'].forEach(id => {
        document.getElementById(id).addEventListener('input', clearLoginError);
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
    document.getElementById('backToCatalogBtn').addEventListener('click', showDocumentCatalog);
    document.getElementById('step1BackBtn').addEventListener('click', showDocumentCatalog);
    document.getElementById('step1NextBtn').addEventListener('click', handleStep1Next);
    document.getElementById('step2BackBtn').addEventListener('click', () => goToWizardStep(1));
    document.getElementById('step2NextBtn').addEventListener('click', handleStep2Next);
    document.getElementById('step3BackBtn').addEventListener('click', () => goToWizardStep(2));

    // Step 3 submit -> POST /api/appointments
    document.getElementById('documentRequestForm').addEventListener('submit', handleRequestSubmit);

    // My Requests filters
    document.getElementById('requestStatusFilter').addEventListener('change', renderRequestsTable);
    document.getElementById('requestSearchInput').addEventListener('input', renderRequestsTable);

    // Appointments pickup scheduler form
    document.getElementById('appointmentForm').addEventListener('submit', handleSchedulePickup);

    // Home Calendar navigation
    const prevMonthBtn = document.getElementById('calPrevMonth');
    const nextMonthBtn = document.getElementById('calNextMonth');
    if (prevMonthBtn && nextMonthBtn) {
        prevMonthBtn.addEventListener('click', () => {
            calendarDate.setMonth(calendarDate.getMonth() - 1);
            renderHomeCalendar();
        });
        nextMonthBtn.addEventListener('click', () => {
            calendarDate.setMonth(calendarDate.getMonth() + 1);
            renderHomeCalendar();
        });
    }
}

// =========================================================
// AUTHENTICATION (API UNCHANGED)
// =========================================================

function checkAuth() {
    const user = localStorage.getItem('user');
    if (user) {
        currentUser = JSON.parse(user);
        showScreen('bookingScreen');
        loadUserData();
    } else {
        showScreen('loginScreen');
    }
}

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
}

function clearLoginError() {
    const errorEl = document.getElementById('loginError');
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
            currentUser = data.user;
            localStorage.setItem('user', JSON.stringify(currentUser));
            localStorage.setItem('token', data.token);
            showScreen('bookingScreen');
            switchView('homeView', 'Home Page');
            loadUserData();
        } else {
            errorEl.textContent = data.message || 'Invalid credentials';
            errorEl.classList.add('show');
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
    currentUser = null;
    appointments = [];
    document.getElementById('loginForm').reset();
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
        showDocumentCatalog();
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

    // Populate Step 3 Review Summary
    const fullName = currentUser.fullName || currentUser.studentNumber;
    const purpose = document.getElementById('purpose').value.trim();

    document.getElementById('reviewStudent').textContent = `${fullName} - ${currentUser.studentNumber}`;
    document.getElementById('reviewPurpose').textContent = purpose;
    document.getElementById('reviewPickup').textContent = `${pickupDate} - ${timeSlot}`;
    document.getElementById('reviewLocation').textContent = 'Management Information System Office (MISO)';
    document.getElementById('reviewAmount').textContent = `PHP ${selectedDoc.fee.toFixed(2)}`;

    goToWizardStep(3);
}

// Calls existing POST /api/appointments with exact payload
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

    const token = localStorage.getItem('token');
    const confirmBtn = document.getElementById('confirmRequestBtn');
    confirmBtn.disabled = true;
    confirmBtn.textContent = 'Submitting...';

    try {
        const response = await fetch(`${API_URL}/appointments`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(appointmentData)
        });

        const data = await response.json();

        if (response.ok) {
            // Save UI-only timeSlot locally so it displays in Appointments
            const created = data.appointment || data;
            const key = getAppointmentKey({
                _id: created._id || created.id,
                documentType,
                pickupDate,
                purpose
            });
            saveAppointmentMeta(key, { timeSlot, scheduledDate: pickupDate, cancelled: false });

            alert('Appointment booked successfully! Confirmation email sent.');
            document.getElementById('documentRequestForm').reset();
            showDocumentCatalog();
            await loadAppointments();
            switchView('myRequestsView', 'My Requests');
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

async function loadAppointments() {
    const token = localStorage.getItem('token');

    try {
        const response = await fetch(`${API_URL}/appointments/${currentUser.studentNumber}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        const data = await response.json();
        appointments = Array.isArray(data) ? data : (data.appointments || []);

        renderDashboardStats();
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
        const docLabel = formatDocumentLabel(apt.documentType).toLowerCase();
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
        const docLabel = formatDocumentLabel(apt.documentType);
        const status = getAppointmentStatus(apt);
        const statusClass = status.toLowerCase().replace(/\s+/g, '-');
        const dateLabel = formatShortDate(apt.createdAt || apt.pickupDate);
        const pickupLabel = formatShortDate(apt.pickupDate);
        const detailRowId = `req-detail-${idx}`;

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
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    // Wire expandable row details
    tbody.querySelectorAll('.request-row').forEach(row => {
        row.addEventListener('click', () => {
            const detailRow = document.getElementById(row.dataset.detailId);
            if (detailRow) {
                detailRow.classList.toggle('open');
                row.classList.toggle('expanded');
            }
        });
    });
}

function renderAppointmentsView() {
    const selectEl = document.getElementById('appointmentRequestSelect');
    const listEl = document.getElementById('appointmentsList');
    const metaMap = getAppointmentMetaMap();

    // Populate "Document request" dropdown
    selectEl.innerHTML = '<option value="">Select request</option>';
    appointments.forEach((apt, idx) => {
        const key = getAppointmentKey(apt);
        const reqId = formatRequestId(apt, idx);
        const docLabel = formatDocumentLabel(apt.documentType);
        const option = document.createElement('option');
        option.value = key;
        option.textContent = `${docLabel} (${reqId})`;
        selectEl.appendChild(option);
    });

    // Populate "Your scheduled pickups"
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
        const docLabel = formatDocumentLabel(apt.documentType);
        const dateStr = meta.scheduledDate || toISODate(apt.pickupDate);
        const timeStr = meta.timeSlot || '10:00 AM';
        renderDashboardStats();
        renderHomeCalendar();
        renderRequestsTable();
        renderAppointmentsView();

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

    // Wire Reschedule & Cancel pickup buttons
    listEl.querySelectorAll('.btn-reschedule').forEach(btn => {
        btn.addEventListener('click', () => {
            const key = btn.dataset.key;
            const meta = getAppointmentMetaMap()[key] || {};
            const apt = appointments.find(a => getAppointmentKey(a) === key);

            selectEl.value = key;
            document.getElementById('selectedDate').value = meta.scheduledDate || (apt ? toISODate(apt.pickupDate) : '');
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
    const year = apt.createdAt ? new Date(apt.createdAt).getFullYear() : new Date().getFullYear();
    const suffix = apt._id
        ? String(apt._id).slice(-4).toUpperCase()
        : String(1000 + index + 1);
    return `REQ-${year}-${suffix}`;
}

function getAppointmentStatus(apt) {
    if (apt.status) {
        const s = apt.status.toLowerCase();
        if (s.includes('complete')) return 'Completed';
        if (s.includes('ready')) return 'Ready for Pickup';
        if (s.includes('process') || s.includes('pending')) return 'Processing';
    }

    if (apt.pickupDate) {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const pickup = new Date(apt.pickupDate);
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
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return String(dateValue).slice(0, 10);
    return d.toISOString().split('T')[0];
}

function getAppointmentKey(apt) {
    if (apt._id) return String(apt._id);
    if (apt.id) return String(apt.id);
    return `${apt.documentType}|${toISODate(apt.pickupDate)}|${apt.purpose || ''}`;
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

    // Map active pickup schedules by YYYY-MM-DD
    const metaMap = getAppointmentMetaMap();
    const pickupsByDate = {};

    appointments.forEach(apt => {
        const key = getAppointmentKey(apt);
        const meta = metaMap[key] || {};
        if (meta.cancelled) return;

        const dateStr = meta.scheduledDate || toISODate(apt.pickupDate);
        if (!dateStr) return;

        const status = getAppointmentStatus(apt);
        const isReady = status === 'Ready for Pickup';

        if (!pickupsByDate[dateStr]) {
            pickupsByDate[dateStr] = [];
        }

        pickupsByDate[dateStr].push({
            label: formatDocumentLabel(apt.documentType),
            time: meta.timeSlot || '10:00 AM',
            status,
            isReady
        });
    });

    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayISO = toISODate(new Date());

    let html = '';

    // Leading empty cells
    for (let i = 0; i < firstDayIndex; i++) {
        html += '<div class="calendar-day empty"></div>';
    }

    // Calendar days
    for (let day = 1; day <= daysInMonth; day++) {
        const monthStr = String(month + 1).padStart(2, '0');
        const dayStr = String(day).padStart(2, '0');
        const currentISO = `${year}-${monthStr}-${dayStr}`;

        const dayEvents = pickupsByDate[currentISO] || [];
        const hasReady = dayEvents.some(ev => ev.isReady);
        const hasAny = dayEvents.length > 0;

        const classes = ['calendar-day'];
        if (currentISO === todayISO) classes.push('today');
        if (hasReady) {
            classes.push('ready-pickup'); // Applies green highlight
        } else if (hasAny) {
            classes.push('has-pickup');
        }

        const eventsHtml = dayEvents.map(ev => `
            <div class="cal-event-pill ${ev.isReady ? 'ready' : ''}" 
                 title="${escapeHtml(ev.label)} (${escapeHtml(ev.time)}) - ${escapeHtml(ev.status)}">
                ${escapeHtml(ev.label)}
            </div>
        `).join('');

        html += `
            <div class="${classes.join(' ')}">
                <span class="calendar-day-number">${day}</span>
                ${eventsHtml}
            </div>
        `;
    }

    gridEl.innerHTML = html;
}
