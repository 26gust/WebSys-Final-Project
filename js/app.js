// State
let currentUser = null;
let appointments = [];
let selectedDoc = null;
let currentStep = 1;
let furthestStep = 1;
const HISTORY_MONTHS = 3;
let calendarMonth = manilaDate().slice(0, 7);
let requestedDate = '';
let suspendedDays = new Map();
let countsLoaded = false;
const byId = id => document.getElementById(id);
const mobileLayout = matchMedia('(max-width: 800px)');
const tapCalendar = matchMedia('(max-width: 800px), (hover: none)');
function timeRange(start = '10:00 AM') {
    if (!TIME_SLOTS.includes(start)) return start;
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
    byId('bookingScreen').inert = Boolean(message);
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
    byId('logoutBtn').onclick = async () => {
        if (!await confirmAction(byId('logoutDialog'), 'logout') || !currentUser) return;
        const headers = getAuthHeaders();
        handleLogout();
        setBusy('Logging out…');
        try {
            const [response] = await Promise.all([
                fetch(`${API_URL}/auth/logout`, { method: 'POST', headers, signal: AbortSignal.timeout(8000) }),
                new Promise(resolve => setTimeout(resolve, 450))
            ]);
            if (!response.ok && response.status !== 401) throw new Error();
        } catch {
            sessionStorage.setItem('signInMessage', 'Signed out on this device. Could not confirm server logout.');
        } finally {
            setBusy();
            location.replace('index.html');
        }
    };
    // Another tab changed accounts. Discard the previous profile and its open forms.
    window.addEventListener('storage', event => {
        if (event.key === 'token' || event.key === null) location.reload();
    });
    byId('purpose').onchange = () => {
        byId('otherField').hidden = byId('purpose').value !== 'Other';
        if (!byId('otherField').hidden) byId('otherPurpose').focus();
    };
    for (const id of ['preferredTimeSlot', 'appointmentTimeSlot']) {
        for (const start of TIME_SLOTS) byId(id).add(new Option(timeRange(start), start, start === '10:00 AM', start === '10:00 AM'));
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
    byId('overdueNotice').onclick = () => switchView('appointmentsView', 'Appointments');
    let today = manilaDate();
    let hour = new Date().getUTCHours();
    setInterval(() => {
        const currentHour = new Date().getUTCHours();
        if (today === manilaDate() && hour === currentHour) return;
        hour = currentHour;
        today = manilaDate();
        expireNotifications();
        setTodayDateDisplay();
        setPickupDateBounds();
        if (currentUser) loadAppointments();
    }, 30000);

    setInterval(() => loadAppointments({ background: true }), 20000);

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
    byId('appointmentRequestSelect').onchange = populatePickupFields;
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

function forceSessionLogout(message = 'This session has ended. Please sign in again.') {
    handleLogout();
    sessionStorage.setItem('signInMessage', message);
    location.replace('index.html');
}

function checkAuth() {
    try {
        currentUser = JSON.parse(localStorage.getItem('user'));
    } catch {
        return forceSessionLogout();
    }
    if (!currentUser?.studentNumber || !localStorage.getItem('token')) return forceSessionLogout();
    byId('bookingScreen').classList.add('active');
    loadUserData();
}

function handleLogout() {
    loadSequence++;
    currentUser = null;
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    localStorage.removeItem('sessionId');
    closeMenu();
    byId('bookingScreen').classList.remove('active', 'loading-schedule');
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
    } else if (viewId === 'historyView') {
        renderHistory(byId('historyView'), appointments);
        loadAppointments();
    } else if (viewId === 'homeView') {
        renderHomeCalendar();
    }
}

// =========================================================
// REQUEST DOCUMENTS: CATALOG + 3-STEP WIZARD
// =========================================================

function openRequestWizard(card) {
    selectedDoc = {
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

function warnDuplicate(type, purpose) {
    const existing = duplicateRequest(appointments, type, purpose);
    if (!existing) return false;
    notify(`You already have an open request for this purpose (${formatRequestId(existing)}). Reschedule it in Appointments.`);
    return true;
}

function goToWizardStep(step) {
    if (step > currentStep && !requestPurpose()) {
        notify('Please enter the purpose of your document request.');
        byId(byId('purpose').value === 'Other' ? 'otherPurpose' : 'purpose').focus();
        return;
    }
    if (step > currentStep && warnDuplicate(selectedDoc.name, requestPurpose())) return;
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

    if (warnDuplicate(documentType, purpose)) return;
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
        const preview = location.hostname.endsWith('.vercel.app') && location.hostname !== 'websysg6.vercel.app';
        const response = await fetch(preview ? PORTAL_URL : `${API_URL}/appointments`, {
            method: 'POST',
            headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
            body: JSON.stringify(preview ? { action: 'book', student: currentUser.studentNumber, ...appointmentData } : appointmentData)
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
            await refreshAfterSave(data, `Request submitted for approval. Reserved pickup on ${formatReadableDate(pickupDate)}, ${timeRange(timeSlot)}.`);
        } else {
            if (response.status === 409) {
                goToWizardStep(data.code === 'DUPLICATE_REQUEST' ? 1 : 2);
                await loadAppointments();
            }
            notify(data.message || 'Failed to book appointment');
        }
    } catch (error) {
        notify('Could not confirm the booking. Reload My Requests before trying again.');
    } finally {
        setBusy();
        confirmBtn.disabled = false;
        confirmBtn.textContent = 'Confirm Request';
    }
}

// =========================================================
// FETCH APPOINTMENTS & RENDER ALL VIEWS
// =========================================================

function normalizeAppointment(row) {
    return { ...row, pickupDate: row.pickup_date, documentType: row.document_type, createdAt: requestDate(row.created_at) };
}

function renderSchedule() {
    renderDashboardStats();
    renderHomeCalendar();
    renderRequestsTable();
    renderAppointmentsView();
    renderNotifications();
    if (byId('historyView').classList.contains('active')) renderHistory(byId('historyView'), appointments);
}

async function refreshAfterSave(row, message) {
    // The write already succeeded. Keep its returned record if either follow-up read fails.
    const saved = normalizeAppointment(row);
    const index = appointments.findIndex(apt => apt.id === saved.id);
    if (index < 0) appointments.unshift(saved);
    else appointments[index] = saved;
    await loadAppointments({ showLoading: true, savedMessage: message });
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
let loadingCount = 0;
function pausePolling() {
    return document.hidden || byId('bookingScreen').inert ||
        document.querySelector('dialog[open]') || document.activeElement.matches('input,textarea,select');
}
async function loadAppointments({ showLoading = false, savedMessage = '', background = false } = {}) {
    if (background && (loadingCount || pausePolling())) return;
    if (!currentUser || (!showLoading && byId('bookingScreen').classList.contains('loading-schedule'))) return;
    loadingCount++;
    const sequence = ++loadSequence;
    // Keep existing content visible on background refreshes (e.g. tab focus).
    if (showLoading) setScheduleLoading(true);
    const student = currentUser.studentNumber;
    const options = { headers: getAuthHeaders() };
    try {
        const [response, counts, closed] = await Promise.all([
            fetch(`${API_URL}/appointments/${encodeURIComponent(student)}`, options),
            fetch(`${API_URL}/appointments/availability`, options).catch(() => null),
            portal('closureDetails').catch(() => null)
        ]);
        if (sequence !== loadSequence || !currentUser) return;
        if ([401, 403].includes(response.status)) {
            forceSessionLogout();
            return;
        }
        const data = await response.json();
        const capacity = counts?.ok ? await counts.json().catch(() => null) : null;
        if (sequence !== loadSequence || !currentUser) return;
        if (!response.ok || !Array.isArray(data)) throw new Error('Invalid appointments response');
        const next = data.map(normalizeAppointment);
        const days = new Map((closed || []).map(row => [row.pickup_date, row.reason]));
        if (background && (pausePolling() || !capacity || !closed)) return;
        if (background && countsLoaded && JSON.stringify([next, capacity, [...days]]) ===
            JSON.stringify([appointments, availability, [...suspendedDays]])) return;
        appointments = next;
        availability = capacity || {};
        suspendedDays = days;
        countsLoaded = Boolean(capacity && closed);
        renderSchedule();
        if (!countsLoaded) {
            notify((savedMessage ? 'Saved. ' : '') + 'Pickup availability could not be loaded. Refresh to retry.');
        } else if (savedMessage) {
            notify(savedMessage);
        }
    } catch (error) {
        if (background || !currentUser || sequence !== loadSequence) return;
        availability = {};
        countsLoaded = false;
        if (savedMessage) {
            renderSchedule();
            notify('Saved, but the list could not refresh. Reload before making another change.');
        } else {
            byId('nextPickup').classList.remove('upcoming');
            byId('nextPickup').textContent = 'Could not refresh your schedule. Reload to retry.';
            renderHomeCalendar();
            notify('Could not refresh your requests. Reload to retry.');
        }
        console.error('Failed to load appointments:', error);
    } finally {
        loadingCount--;
        if (sequence === loadSequence && !background) setScheduleLoading(false);
    }
}

function missedPickup(apt) {
    return isOverdue(apt.pickupDate, apt.pickup_time, apt.status);
}

function renderDashboardStats() {
    const overdue = appointments.filter(missedPickup).length;
    const notice = byId('overdueNotice');
    notice.hidden = !overdue;
    notice.textContent = `${overdue} overdue pickup${overdue === 1 ? '' : 's'} · Review or reschedule →`;
    const next = appointments.filter(a => a.pickupDate >= manilaDate() && !missedPickup(a) &&
        !['Completed', 'Cancelled', 'Rejected'].includes(getAppointmentStatus(a)))
        .sort((a, b) => a.pickupDate.localeCompare(b.pickupDate) || TIME_SLOTS.indexOf(a.pickup_time) - TIME_SLOTS.indexOf(b.pickup_time))[0];
    byId('nextPickup').classList.toggle('upcoming', Boolean(next));
    byId('nextPickup').textContent = next
        ? `${getAppointmentStatus(next) === 'Pending' ? 'Pending review' : 'Next pickup'} · ${next.documentType} · ${formatShortDate(next.pickupDate)} · ${timeRange(next.pickup_time)}`
        : 'No upcoming pickups scheduled.';
    const total = appointments.length;
    let inProgress = 0;
    let readyForPickup = 0;

    appointments.forEach(apt => {
        const status = getAppointmentStatus(apt);
        if (status === 'Processing' || status === 'Pending') inProgress++;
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

    const filtered = appointments.filter(apt => {
        const status = getAppointmentStatus(apt);
        const docLabel = apt.documentType.toLowerCase();
        const reqId = formatRequestId(apt).toLowerCase();

        const matchesStatus = filterValue === 'all' || status === filterValue || (filterValue === 'overdue' && missedPickup(apt));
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

    const expanded = new Set(Array.from(tbody.querySelectorAll('.request-row.expanded'), row => row.dataset.id));
    tbody.innerHTML = filtered.map((apt, idx) => {
        const reqId = formatRequestId(apt);
        const docLabel = apt.documentType;
        const status = getAppointmentStatus(apt);
        const statusClass = status.toLowerCase().replace(/\s+/g, '-');
        const dateLabel = formatShortDate(apt.createdAt || apt.pickupDate);
        const pickupLabel = formatShortDate(apt.pickupDate);
        const detailRowId = `req-detail-${idx}`;
        const canCancel = !['Cancelled','Completed','Rejected'].includes(status);

        return `
            <tr class="request-row" data-id="${escapeHtml(apt.id)}" data-detail-id="${detailRowId}">
                <td>
                    <div class="req-doc-name">${escapeHtml(docLabel)}</div>
                    <div class="req-id">${escapeHtml(reqId)}</div>
                </td>
                <td>${escapeHtml(dateLabel)}</td>
                <td>
                    <span class="status-badge status-${statusClass}">${escapeHtml(status)}</span>
                    ${missedPickup(apt) ? '<span class="status-badge status-overdue">Overdue</span>' : ''}
                </td>
                <td class="text-right">
                    <button type="button" class="row-chevron-btn" aria-expanded="false" aria-label="Toggle request details">&rsaquo;</button>
                </td>
            </tr>
            <tr id="${detailRowId}" class="request-detail-row">
                <td colspan="4">
                    <div class="request-detail-box">
                        ${moveNotice(apt)}
                        ${apt.rejection_reason ? `<p><strong>Reason for rejection</strong> · ${escapeHtml(apt.rejection_reason)}</p>` : ''}
                        ${['Cancelled', 'Rejected'].includes(status) ? '' : `<div class="tracker">
                            <span>${status === 'Pending' ? 'Pending review' : 'Approved'}</span><span class="${status === 'Pending' ? 'pending' : ''}">Processing</span>
                            <span class="${['Pending','Processing'].includes(status) ? 'pending' : ''}">${status === 'Completed' ? 'Picked up' : 'Ready for pickup'}</span>
                        </div>`}
                        <div><strong>Purpose:</strong> ${escapeHtml(apt.purpose || '—')}</div>
                        <div><strong>Pickup Date:</strong> ${escapeHtml(pickupLabel)} · ${escapeHtml(timeRange(apt.pickup_time))}</div>
                        <div><strong>Location:</strong> Management Information System Office (MISO)</div>
                        ${canCancel ? `
                            <div>
                                <button type="button"
                                        class="btn-danger-outline btn-sm btn-cancel-request"
                                        data-id="${escapeHtml(apt.id)}">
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
        if (expanded.has(row.dataset.id)) row.click();
    });

    tbody.querySelectorAll('.btn-cancel-request').forEach(bindCancellation);
}

function bindCancellation(button) {
    button.onclick = async () => {
        const id = button.dataset.id;
        const apt = appointments.find(item => item.id === id);
        if (!apt || !await confirmCancellation(id)) return;
        try {
            await updateAppointment(id, { status: 'Cancelled', expectedDate: apt.pickupDate, expectedTime: apt.pickup_time });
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
        if (response.status === 409) await loadAppointments();
        throw new Error(data.message || 'Could not update the request.');
    }
    const message = changes.status ? 'Request cancelled. Your pickup slot has been released.' : 'Pickup schedule saved!';
    await refreshAfterSave(await response.json(), message);
}

function populatePickupFields() {
    const apt = appointments.find(a => a.id === byId('appointmentRequestSelect').value);
    byId('selectedDate').value = apt && !missedPickup(apt) ? apt.pickupDate : '';
    byId('selectedDate').dataset.original = apt?.pickupDate || '';
    byId('appointmentTimeSlot').dataset.original = apt?.pickup_time || '';
    byId('appointmentTimeSlot').value = apt?.pickup_time || '10:00 AM';
}

function renderAppointmentsView() {
    const selectEl = document.getElementById('appointmentRequestSelect');
    const listEl = document.getElementById('appointmentsList');
    const active = appointments.filter(a => !['Cancelled', 'Completed', 'Rejected'].includes(getAppointmentStatus(a)));

    active.sort((a,b) => Number(missedPickup(b)) - Number(missedPickup(a)) || a.pickupDate.localeCompare(b.pickupDate));
    const selected = selectEl.value;
    selectEl.innerHTML = '<option value="">Select request</option>';
    active.forEach(apt => {
        const label = `${apt.documentType} (${formatRequestId(apt)})`;
        selectEl.appendChild(new Option(label, apt.id));
    });

    if (active.some(apt => apt.id === selected)) selectEl.value = selected;
    else if (selected) populatePickupFields();
    if (active.length === 0) {
        listEl.innerHTML = '<p class="empty-state">No scheduled pickups yet. Request a document to book a slot.</p>';
        return;
    }

    listEl.innerHTML = active.map(apt => `
        <div class="pickup-card">
            <div class="pickup-card-header"><h3>${escapeHtml(apt.documentType)}</h3>
                ${missedPickup(apt) ? '<span class="status-badge status-overdue">Overdue</span>' : ''}</div>
            <div class="pickup-card-meta">${escapeHtml(formatShortDate(apt.pickupDate))} &bull; ${escapeHtml(timeRange(apt.pickup_time))}</div>
            <div class="pickup-card-location">Management Information System Office · ${escapeHtml(getAppointmentStatus(apt))}</div>
            ${moveNotice(apt)}
            <div class="pickup-card-actions">
                <button type="button" class="btn-outline btn-sm btn-reschedule" data-id="${escapeHtml(apt.id)}">Reschedule</button>
                <button type="button" class="btn-danger-outline btn-sm btn-cancel-pickup" data-id="${escapeHtml(apt.id)}">Cancel request</button>
            </div>
        </div>
    `).join('');

    listEl.querySelectorAll('.btn-reschedule').forEach(btn => {
        btn.addEventListener('click', () => {
            selectEl.value = btn.dataset.id;
            populatePickupFields();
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
    const apt = appointments.find(item => item.id === id);
    if (!apt || !pickupDate) {
        notify('Please select a request and a pickup date.');
        return;
    }

    if (byId('selectedDate').dataset.original !== apt.pickupDate || byId('appointmentTimeSlot').dataset.original !== apt.pickup_time) {
        populatePickupFields();
        return notify('This pickup changed. Review its new schedule before saving.');
    }
    if (pickupDate === apt.pickupDate && pickupTime === apt.pickup_time) return notify('Choose a different date or time.');
    if (suspendedDays.has(pickupDate)) return notify('Processing is suspended for this day.');
    const invalid = dateError(pickupDate, apt.documentType, apt.createdAt, pickupTime);
    if (invalid) return notify(invalid);

    try {
        await updateAppointment(id, { pickupDate, pickupTime, expectedDate: apt.pickupDate, expectedTime: apt.pickup_time });
        document.getElementById('appointmentForm').reset();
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

function setPickupDateBounds() {
    const todayStr = manilaDate();
    ['preferredPickupDate', 'selectedDate'].forEach(id => {
        const input = document.getElementById(id);
        input.min = todayStr;
        input.max = calendarLimit();
    });
}

function pickupDateError(iso, documentType) {
    if (suspendedDays.has(iso)) return 'Processing is suspended for this day.';
    const invalid = dateError(iso, documentType);
    if (invalid) return invalid;
    if ((availability[iso] || 0) >= MAX_BOOKINGS_PER_DAY) return 'That date is fully booked.';
    return '';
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

function formatRequestId(apt) {
    const year = (apt.createdAt || apt.pickupDate).slice(0, 4);
    return `REQ-${year}-${apt.id.slice(-4).toUpperCase()}`;
}

function moveNotice(apt) {
    if (!apt.moved_from || !apt.move_reason) return '';
    return `<p>Moved from ${escapeHtml(formatShortDate(apt.moved_from))} due to suspension · ${escapeHtml(apt.move_reason)}</p>`;
}

function getAppointmentStatus(apt) {
    if (apt.rejection_reason) return 'Rejected';
    if (apt.status) {
        const s = apt.status.toLowerCase();
        if (s.includes('cancel')) return 'Cancelled';
        if (s.includes('complete')) return 'Completed';
        if (s.includes('ready')) return 'Ready for Pickup';
        if (s.includes('pending')) return 'Pending';
    }

    // Legacy approvals and accepted requests require staff confirmation.
    return 'Processing';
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
    const holiday = holidayNameFor(iso);
    const badges = [];
    if (iso < today) badges.push({ label: 'Past date' });
    if (isWeekend(iso)) badges.push({ label: 'Weekend' });
    if (suspendedDays.has(iso)) badges.push({ label: 'Processing suspended', tone: 'paused' });
    if (holiday) badges.push({ label: 'Holiday', tone: 'holiday' });

    // Full working days still open for viewing existing appointments.
    const open = badges.length === 0;
    const eligible = open && countsLoaded && left > 0 && iso >= firstPickup;
    if (countsLoaded && !left) badges.push({ label: 'Fully booked', tone: 'full' });
    else if (open && !countsLoaded) badges.push({ label: 'Availability unavailable' });
    else if (open && !eligible) badges.push({ label: 'New requests need one working day.' });
    else if (eligible && left <= 2) badges.push({ label: 'Almost full', tone: 'nearly-full' });

    return { badges, holiday, reason: suspendedDays.get(iso), open, eligible, count, left };
}

function dayStatusMarkup({ badges, holiday, reason }) {
    if (!badges.length) return '';
    const tags = badges.map(({ label, tone = '' }) =>
        `<span class="day-reason ${tone}">${escapeHtml(label)}</span>`
    ).join('');
    return `<div class="day-reasons">${tags}</div>${reason ? `<p>${escapeHtml(reason)}</p>` : ''}${holiday ? `<p>${escapeHtml(holiday)}</p>` : ''}`;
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
    const current = manilaDate().slice(0, 7);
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
    const historical = calendarMonth < manilaDate().slice(0, 7);
    appointments.forEach(apt => {
        const dateStr = apt.pickupDate;
        if (!dateStr.startsWith(calendarMonth)) return;
        const status = getAppointmentStatus(apt);
        if (status === 'Rejected' || (!historical && status === 'Cancelled')) return;
        (pickupsByDate[dateStr] ||= []).push({
            label: apt.documentType,
            time: timeRange(apt.pickup_time),
            status,
            isReady: status === 'Ready for Pickup'
        });
    });

    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstPickup = Object.keys(PROCESSING_DAYS).map(type => earliestPickup(type)).sort()[0];
    const dayInfo = {};
    const todayISO = manilaDate();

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
        const collected = isChosenInRequest && !cancelled && dayEvents.every(ev => ['Completed','Cancelled'].includes(ev.status));
        const hasReady = isChosenInRequest && !isFullyBooked && dayEvents.some(ev => ev.isReady);

        const interactive = open || tapCalendar.matches;
        const classes = ['calendar-day'];
        if (!open) classes.push('closed');
        if (interactive) classes.push('clickable-day');
        if (!tapCalendar.matches && (badges.length || count > 0 || isChosenInRequest)) classes.push('has-hint');
        if (currentISO === todayISO) classes.push('today');
        if (selectedCalendarISO === currentISO) classes.push('selected-day');

        // Holidays automatically render yellow; request states render when chosen in a request
        if (suspendedDays.has(currentISO)) {
            classes.push('paused');
        } else if (isFullyBooked) {
            classes.push('fully-booked'); // Red
        } else if (holidayName) {
            classes.push('holiday-day'); // Yellow automatically on holidays
        } else if (cancelled || collected) {
            classes.push('cancelled-day');
        } else if (isChosenInRequest && hasReady) {
            classes.push('ready-pickup'); // Green
        } else if (isChosenInRequest) {
            classes.push('has-pickup'); // Blue
        }

        const label = (suspendedDays.has(currentISO) && 'Suspended') || holidayName || (cancelled ? 'Cancelled' : collected ? 'Picked up' : dayEvents.length > 1 ? `${dayEvents.length} requests` : dayEvents[0]?.label);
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
    const date = new Date(manilaDate() + 'T00:00:00Z');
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
    const today = manilaDate();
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
        const overdue = missedPickup(apt);
        const reminder = pickupDate === tomorrowISO && ['Processing','Ready for Pickup'].includes(status);
        if (pickupDate <= cutoff && !moved && (!old || old.status === status)) continue;
        const suspension = apt.moved_from && apt.move_reason ? apt.moved_from + ' · ' + apt.move_reason : '';
        snapshot[id] = { status, schedule, reminder, overdue, suspension };
        if (status === 'Rejected') {
            if (old?.status !== status) add('Request rejected', detail + ' · ' + apt.rejection_reason);
            continue;
        }
        if (status === 'Cancelled' || status === 'Completed') {
            if (old?.status !== status) add('Request ' + status.toLowerCase(), detail);
            continue;
        }
        const ready = status === 'Ready for Pickup' && old?.status !== status;
        if (status !== 'Pending' && (!old || old.status === 'Pending' || ready)) {
            add('Pickup checklist', `${documentType} · Pay PHP 50 at the cashier. Bring your receipt, student ID and request reference to MISO.`);
        }
        if (!old && status === 'Pending') add('Request submitted for review', detail);
        if (status !== 'Pending' && (!old || old.status === 'Pending')) add('Request approved', detail);
        if (suspension && old?.suspension !== suspension) add('Pickup moved after suspension', detail + ' · ' + apt.move_reason);
        else if (moved) add('Pickup rescheduled', detail);
        if (reminder && (!old?.reminder || moved)) add('Pickup tomorrow', detail);
        if (ready) add('Ready for pickup', detail);
        if (overdue && (!old?.overdue || moved)) add('Pickup window passed', detail + ' · Reschedule in Appointments.');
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
