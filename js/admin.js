const $ = id => document.getElementById(id);
let today = manilaDate();
const overdue = row => isOverdue(row.date, row.time, stages[row.stage]);
const stages = ['Pending', 'Processing', 'Ready for pickup'];
const escapeText = str => String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const pretty = iso => new Date(iso).toLocaleDateString('en-US',{timeZone:'UTC',dateStyle:'long'});
const shift = (date,days) => new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
const atDay = date => data.requests.filter(r => r.date === date);
const booked = date => atDay(date).length + (data.completedCounts?.[date] || 0);
const owner = r => data.users.find(u => u.id === r.user) || { name: 'Student', id: r.user };

let data = { users: [], requests: [], closed: [] };
let month = today.slice(0,7);
let requestSearch = '', requestStage = '', requestDateFilter = '';
let page = 'Calendar', selected = '', filter = '', timer;
const modal = $('modal');
const dateDialog = $('dateDialog');
const shell = $('bookingScreen');
function toast(message) {
    clearTimeout(timer);
    $('toast').textContent = message;
    $('toast').hidden = false;
    timer = setTimeout(()=>$('toast').hidden=true,5000);
}

function exitAdmin(message) {
    sessionStorage.removeItem('adminToken');
    if (message) sessionStorage.setItem('signInMessage', message);
    location.replace('index.html');
}

async function adminCall(action, fields) {
    try {
        return await portal(action, fields, sessionStorage.getItem('adminToken'));
    } catch (error) {
        if (error.status === 401) exitAdmin(error.message);
        throw error;
    }
}

let refreshVersion = 0;
let polling = false;
function mayRefresh() {
    return !document.hidden && !modal.open && !shell.inert && shell.classList.contains('active') &&
        !document.activeElement.matches('input,textarea,select');
}

async function refreshQuietly() {
    if (polling || !mayRefresh()) return;
    const version = refreshVersion;
    const view = page;
    polling = true;
    try {
        const next = await adminCall('state');
        if (!mayRefresh() || version !== refreshVersion || page !== view) return;
        const changed = JSON.stringify(data) !== JSON.stringify(next);
        data = next;
        if (page === 'Transaction History' || page === 'Activity Log') {
            const panel = $('work').firstElementChild;
            const rows = await adminCall(page === 'Activity Log' ? 'activity' : 'history');
            if (!panel?.isConnected || !mayRefresh() || version !== refreshVersion || page !== view) return;
            if (page === 'Activity Log') renderActivity(panel, rows);
            else renderHistory(panel, rows, new Map(data.users.map(u=>[u.id,u.name])));
        } else if (changed) render();
    } catch {
        toast('Could not refresh. Retrying automatically.');
    } finally { polling = false; }
}
setInterval(refreshQuietly, 20000);
document.addEventListener('visibilitychange', refreshQuietly);

async function refresh(message) {
    refreshVersion++;
    $('busy').hidden = false;
    $('busy').firstElementChild.textContent = 'Loading dashboard…';
    shell.inert = true;
    try {
        data = await adminCall('state');
        $('userStudentNumber').textContent = data.username;
        shell.classList.add('active');
        render();
        if (message) toast(message);
    } catch (error) {
        if (!shell.classList.contains('active')) exitAdmin(error.message);
        else toast(message ? message + '. Refresh to load the latest data.' : error.message);
    } finally {
        shell.inert = false;
        $('busy').hidden = true;
    }
}

function confirmEdit(title,content,submit,apply,danger=false) {
    const returnToDate = dateDialog.open ? dateDialog.dataset.date : '';
    if (returnToDate) dateDialog.close();
    modal.innerHTML = `<form><h2>${title}</h2>${content}<p role="alert"></p>
        <footer><button class="btn-outline" type="button">Cancel</button>
        <button type="submit" class="${danger?'btn-danger-outline':'btn-primary'}">${submit}</button></footer></form>`;
    const form = modal.querySelector('form');
    form.querySelector('button').onclick = ()=>modal.close();
    modal.oncancel = event => { if(form.inert) event.preventDefault(); };
    modal.onclose = () => form.reset();
    form.onsubmit = async event => {
        event.preventDefault();
        if (form.inert) return;
        const fields = new FormData(form);
        const password = form.elements.adminPassword;
        if (password) password.value = '';
        form.inert = true;
        const button = form.querySelector('[type=submit]');
        button.textContent = 'Please wait…';
        try {
            const message = await apply(fields);
            modal.close();
            if (message) await refresh(message);
            if (returnToDate) showDateDialog(returnToDate);
        } catch (error) {
            form.querySelector('[role=alert]').textContent = error.message;
        } finally {
            form.inert = false;
            button.textContent = submit;
        }
    };
    modal.showModal();
}

const icons = {
    Calendar:'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21M9 15L11 17L15 13',
    'Transaction History':'M3 5V10H8M3 10A9 9 0 1 1 5 18M12 7V12L16 14',
    Requests:'M4 4H20V21H4ZM8 9H9M12 9H16M8 14H9M12 14H16',
    'Activity Log':'M3 12H7L10 4L14 20L17 12H21',
    'Account settings':'M16 8A4 4 0 1 1 8 8A4 4 0 1 1 16 8M4 21V19Q4 14 12 14T20 19V21',
    Locked:'M7 11V7A5 5 0 0 1 17 7V11M5 11H19V21H5ZM12 15V17',
    Unlock:'M7 11V6A5 5 0 0 1 17 6M5 11H19V21H5ZM12 15V17',
    'Reset password':'M14 10A5 5 0 1 0 10 14L17 21L21 17L18 14L16 16L14 14L16 12Z',
    'Edit account':'M4 16L16 4L20 8L8 20H4ZM13 7L17 11',
    Delete:'M3 6H21M9 6V3H15V6M6 6L7 21H17L18 6M10 10V17M14 10V17'
};
const icon = name => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[name]}"/></svg>`;
$('adminNav').innerHTML = ['Calendar','Requests','Transaction History','Activity Log','Account settings'].map(name =>
    `<button class="nav-item" title="${name}" aria-label="${name}">${icon(name)}<span>${name}</span></button>`).join('');
function navigate(name,date='') {
    shell.classList.remove('drawer-open');
    page=name;
    selected=date;
    filter='';
    requestSearch='';
    requestStage='';
    requestDateFilter='';
    render();
    window.scrollTo(0,0);
}
$('adminNav').onclick=e=>{
    const button=e.target.closest('button');
    if(button) navigate(button.title);
};
$('menuToggle').onclick=()=>{
    const compact=shell.classList.toggle('compact');
    $('menuToggle').ariaLabel=compact?'Expand sidebar':'Collapse sidebar';
    $('menuToggle').setAttribute('aria-expanded',!compact);
};
$('openMenu').onclick=()=>shell.classList.add('drawer-open');
$('closeMenu').onclick=$('shade').onclick=()=>shell.classList.remove('drawer-open');
document.addEventListener('keydown',e=>{if(e.key==='Escape')shell.classList.remove('drawer-open')});
$('logoutBtn').onclick=()=>confirmEdit('Log out?', '<p>End this admin session?</p>', 'Log out', async () => {
    modal.close();
    $('busy').hidden = false;
    $('busy').firstElementChild.textContent = 'Logging out…';
    try {
        await adminCall('logout');
        exitAdmin();
    } catch {
        exitAdmin('Signed out locally. Could not confirm server logout.');
    }
});
$('refresh').onclick = () => refresh();
if (sessionStorage.getItem('adminToken')) refresh();
else exitAdmin('Sign in as an administrator to continue.');
$('queue').onclick=()=>navigate('Requests');
// Re-evaluate overdue badges as pickup windows end without interrupting a dialog.
let lastHour = Math.floor(Date.now() / 3600000);
setInterval(() => {
    const hour = Math.floor(Date.now() / 3600000);
    if (hour === lastHour || !mayRefresh()) return;
    lastHour = hour;
    if (page === 'Calendar' || page === 'Requests') render();
}, 30000);

function render() {
    today = manilaDate();
    if (month < today.slice(0,7)) month = today.slice(0,7);
    $('breadcrumbCurrent').textContent=selected?'Daily pickups':page;
    document.querySelectorAll('.nav-item').forEach(b=>b.classList.toggle('active',b.title===page));
    $('homeView').classList.toggle('active',page==='Calendar');
    $('work').classList.toggle('active',page!=='Calendar');
    if(page==='Calendar') calendar();
    else if(page==='Requests') requests();
    else if(page==='Transaction History' || page==='Activity Log') showAdminHistory();
    else accounts();
}

function renderActivity(panel, rows) {
    const labels = { add:'Account created', edit:'Account edited', reset:'Password reset', unlock:'Account unlocked',
        delete:'Account deleted', accept:'Request accepted', reject:'Request rejected', ready:'Document ready',
        collect:'Pickup confirmed', move:'Pickup moved', suspend:'Processing suspended', resume:'Processing resumed' };
    const date = new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila', dateStyle:'medium', timeStyle:'short'});
    panel.innerHTML = `<h1 class="page-title">Activity Log</h1>
        <p class="page-subtitle">Admin actions · Philippine time</p>
        ${rows.map(row=>`<article class="history-row">
            <div><strong>${escapeText(labels[row.action] || row.action)}</strong>
            <p>${escapeText(row.subject)}</p>${row.detail?`<p>${escapeText(row.detail)}</p>`:''}</div>
            <div class="history-outcome">${escapeText(row.username)}<p>${date.format(new Date(row.happened_at))}</p></div>
        </article>`).join('') || '<p class="record">No admin actions recorded yet.</p>'}`;
}

async function showAdminHistory() {
    const panel = document.createElement('div');
    const activity = page === 'Activity Log';
    panel.textContent = 'Loading records…';
    $('work').replaceChildren(panel);
    try {
        const rows = await adminCall(activity ? 'activity' : 'history');
        if (!panel.isConnected) return;
        if (activity) return renderActivity(panel, rows);
        const names = new Map(data.users.map(user => [user.id,user.name]));
        renderHistory(panel, rows, names);
    } catch {
        panel.textContent = 'Could not load history. Select Refresh to retry.';
    }
}

function calendar() {
    $('currentDateDisplay').textContent=pretty(today);
    $('summary').textContent=atDay(today).length+' pickups scheduled today · '+data.requests.filter(overdue).length+' overdue';
    $('totals').innerHTML=stages.map((label,i)=>`<div class="stat-card"><span class="stat-label">${label}</span>
        <strong class="stat-value">${data.requests.filter(r=>r.stage===i).length}</strong></div>`).join('');
    const first=month+'-01';
    $('calMonthYear').textContent=new Date(first).toLocaleDateString('en-US',{timeZone:'UTC',month:'long',year:'numeric'});
    $('calPrevMonth').disabled=month<=today.slice(0,7);
    $('calNextMonth').disabled=month>=calendarLimit().slice(0,7);
    let cells='<div class="calendar-day empty"></div>'.repeat(new Date(first).getUTCDay());
    for(let date=first;date.startsWith(month);date=shift(date,1)) {
        const rows=atDay(date);
        const holiday=holidayNameFor(date);
        const suspended=data.closed.includes(date);
        const disabled=!isOpenDay(date)||(date<today && !rows.length);
        const done=rows.length&&rows.every(r=>r.stage===2);
        const style=suspended?'paused':holiday?'holiday-day':booked(date)>=MAX_BOOKINGS_PER_DAY?'fully-booked':done?'ready-pickup':rows.length?'has-pickup':'';
        const label=suspended?'Suspended':holiday|| (rows.length?rows.length+(done?' ready':' scheduled'):'');
        cells+=`<button class="calendar-day ${style} ${disabled?'closed':'clickable-day'} ${date===today?'today':''}"
            data-date="${date}" ${disabled?'disabled':''} title="${pretty(date)} ${label}">
            <span class="calendar-day-number">${Number(date.slice(-2))}</span>
            ${label?`<span class="cal-event-pill">${label}</span>`:''}</button>`;
    }
    $('homeCalendarGrid').innerHTML=cells;
}
$('calPrevMonth').onclick=()=>{month=shift(month+'-01',-1).slice(0,7);calendar()};
$('calNextMonth').onclick=()=>{month=shift(month+'-01',31).slice(0,7);calendar()};
$('homeCalendarGrid').onclick=e=>{
    const cell=e.target.closest('button');
    if(cell && !cell.disabled) showDateDialog(cell.dataset.date);
};

function overdueToggle(rows, active, attribute) {
    return `<button type="button" class="btn-outline btn-sm overdue-toggle" ${attribute}
        aria-pressed="${active}">Overdue only (${rows.filter(overdue).length})</button>`;
}

dateDialog.onclick = event => {
    if (event.target !== dateDialog) return;
    const {left, right, top, bottom} = dateDialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
        dateDialog.close();
    }
};

let dateSearch='', dateAction='', dateSort='action', dateOverdue=false;
function showDateDialog(date) {
    const all=atDay(date);
    const rows=all.filter(row=>!dateOverdue||overdue(row))
        .filter(row=>!dateAction||String(row.stage)===dateAction);
    const compare={
        action:(a,b)=>a.stage-b.stage,
        name:(a,b)=>owner(a).name.localeCompare(owner(b).name),
        student:(a,b)=>a.user.localeCompare(b.user),
        document:(a,b)=>a.doc.localeCompare(b.doc)
    }[dateSort] || ((a,b)=>a.stage-b.stage);
    rows.sort((a,b)=>compare(a,b)||TIME_SLOTS.indexOf(a.time)-TIME_SLOTS.indexOf(b.time));
    const query=dateSearch.trim().toLowerCase();
    const visible=rows.filter(r=>[owner(r).name,r.user,r.doc,requestRef(r),r.date,pretty(r.date)]
        .join(' ').toLowerCase().includes(query));
    dateDialog.dataset.date=date;
    dateDialog.innerHTML=`<div class="date-dialog-head"><div><h2>${pretty(date)}</h2><p>${all.length} active pickup${all.length===1?'':'s'} · ${Math.max(0,MAX_BOOKINGS_PER_DAY-booked(date))} slots available</p></div>
        <button type="button" class="icon-button" data-close-date aria-label="Close">×</button></div>
        <div class="date-dialog-filters"><input type="search" data-date-search value="${escapeText(dateSearch)}" placeholder="Name, student number, document, reference or date" aria-label="Search this day's requests">
        <select data-date-action aria-label="Filter by next action"><option value="">All actions</option><option value="0">Accept request</option><option value="1">Confirm processing</option><option value="2">Mark as picked up</option></select>
        <select data-date-sort aria-label="Sort requests"><option value="action">Sort by action</option><option value="name">Sort by name</option><option value="student">Sort by student number</option><option value="document">Sort by document</option></select>
        ${overdueToggle(all, dateOverdue, 'data-overdue')}</div>
        <div class="date-dialog-list">${visible.map(r=>`<article class="record request-entry">
            <div class="details"><strong>${escapeText(owner(r).name)}</strong> <span class="tag state${r.stage}">${stages[r.stage]}</span>
            ${overdue(r)?'<span class="tag state0">Overdue</span>':''}
            <p>${escapeText(r.user)} · ${escapeText(r.doc)} · ${escapeText(r.purpose)} · ${pretty(r.date)} · ${escapeText(r.time)}</p></div>
            <div class="request-actions">${r.stage===0?`<button type="button" class="btn-danger-outline btn-sm" data-date-reject="${r.id}">Reject</button>`:''}
            <button type="button" class="btn-primary btn-sm" data-date-action-id="${r.id}">${['Accept request','Confirm processing done','Mark as picked up'][r.stage]}</button></div></article>`).join('') || `<p class="record date-dialog-empty">${all.length?'No requests match these filters.':'No active requests for this date.'}</p>`}</div>
        <footer class="date-dialog-footer"><button type="button" class="btn-outline" data-view-more>View more in Requests</button></footer>`;
    dateDialog.querySelector('[data-close-date]').onclick=()=>dateDialog.close();
    dateDialog.querySelector('[data-date-search]').oninput=e=>{const value=e.target.value;const position=e.target.selectionStart;dateSearch=value;showDateDialog(date);const input=dateDialog.querySelector('[data-date-search]');input.focus();input.setSelectionRange(position,position)};
    dateDialog.querySelector('[data-date-action]').value=dateAction;
    dateDialog.querySelector('[data-date-action]').onchange=e=>{dateAction=e.target.value;showDateDialog(date)};
    dateDialog.querySelector('[data-date-sort]').value=dateSort;
    dateDialog.querySelector('[data-date-sort]').onchange=e=>{dateSort=e.target.value;showDateDialog(date)};
    dateDialog.querySelector('[data-overdue]').onclick=()=>{dateOverdue=!dateOverdue;showDateDialog(date)};
    dateDialog.querySelector('[data-view-more]').onclick=()=>{dateDialog.close();navigate('Requests');requestDateFilter=date;requests()};
    dateDialog.querySelectorAll('[data-date-reject]').forEach(button=>button.onclick=()=>rejectRequest(all.find(r=>r.id===button.dataset.dateReject)));
    dateDialog.querySelectorAll('[data-date-action-id]').forEach(button=>button.onclick=()=>processRequest(all.find(r=>r.id===button.dataset.dateActionId)));
    if(!dateDialog.open) dateDialog.showModal();
}

function reasonField(label) {
    return `<label>${label}<textarea required name="reason" maxlength="240" rows="3" placeholder="Explain why in 240 characters or fewer"></textarea></label>`;
}

function changeDay() {
    const day=requestDateFilter||selected;
    if(data.closed.includes(day)) {
        confirmEdit('Resume processing?',`<p>Reopen ${pretty(day)}. Moved pickups keep their new dates.</p>`,'Resume',async ()=>{
            await adminCall('resume',{ day });
            return 'Processing resumed';
        });
        return;
    }
    const moves=[];
    let next=day;
    for(const row of atDay(day)) {
        while(next===day||!isOpenDay(next)||data.closed.includes(next)||
              booked(next)+moves.filter(m=>m.next===next).length>=MAX_BOOKINGS_PER_DAY) {
            next=shift(next,1);
            if(next>calendarLimit()) {
                confirmEdit('No available dates','<p>There is no room to move all pickups.</p>','OK',()=>{});
                return;
            }
        }
        moves.push({row,next});
    }
    confirmEdit('Suspend processing?',`<p>Close ${pretty(day)} for pickups. ${moves.length?'The following pickups will move to the next available working day.':'No pickups need to move.'}</p>`+
        moves.map(({row,next})=>`<p><b>${escapeText(owner(row).name)}</b><br>${pretty(next)} · ${escapeText(row.time)}</p>`).join('') + reasonField('Public suspension reason · visible to all students'),'Suspend day',async form=>{
            await adminCall('suspend',{ day, reason: form.get('reason'), moves: moves.map(m=>({id:m.row.id, destination:m.next})) });
            return 'Processing suspended';
        },true);
}

function requestRef(row) {
    const year = (requestDate(row.createdAt) || row.date).slice(0,4);
    return 'REQ-' + year + '-' + row.id.slice(-4).toUpperCase();
}

function requests() {
    const all = data.requests;
    const rows = all.filter(row => !filter || overdue(row)).sort((a,b) =>
        a.date.localeCompare(b.date) || TIME_SLOTS.indexOf(a.time)-TIME_SLOTS.indexOf(b.time) || a.stage-b.stage);
    const filteredRows = rows.filter(row => (!requestStage || String(row.stage) === requestStage) &&
        (!requestDateFilter || row.date === requestDateFilter));
    const actions=['Accept request','Confirm processing done','Mark as picked up'];
    const headings=['Accept request?','Mark ready for pickup?','Confirm document pickup?'];
    const suspensionDate = requestDateFilter || selected;
    const canSuspend = suspensionDate && suspensionDate >= today;
    const isSuspended=data.closed.includes(suspensionDate), isFull=booked(suspensionDate)>=MAX_BOOKINGS_PER_DAY;
    const holiday=holidayNameFor(suspensionDate);
    const dayNotice=isSuspended?`<p class="day-notice suspended">${pretty(suspensionDate)} · Processing suspended${data.reasons?.[suspensionDate]?` · ${escapeText(data.reasons[suspensionDate])}`:''}</p>`:holiday?`<p class="day-notice holiday">${pretty(suspensionDate)} · Holiday · ${escapeText(holiday)}</p>`:isFull?`<p class="day-notice full">${pretty(suspensionDate)} · Fully booked · No slots available</p>`:'';
    $('work').innerHTML=`<div class="bar"><h1>Document requests</h1>
        ${canSuspend?`<button id="suspend" class="${data.closed.includes(suspensionDate)?'btn-outline':'btn-danger-outline suspend-day'}">${data.closed.includes(suspensionDate)?'Resume processing':'Suspend processing'}</button>`:''}</div>
        ${dayNotice}
        <div class="history-filters request-filters">
        <input id="requestSearch" type="search" placeholder="Name, student number, document, reference or date" aria-label="Search active requests">
        <select id="requestStageFilter" aria-label="Filter requests by next action">
            <option value="">All next actions</option><option value="0">Accept request</option>
            <option value="1">Confirm processing</option><option value="2">Mark as picked up</option>
        </select>
        <label class="request-date-filter">Appointment date <input id="appointmentDateFilter" type="date" aria-label="Filter by appointment date"></label>
        ${overdueToggle(all, Boolean(filter), 'id="overdueOnly"')}</div>
        <p id="noMatches" hidden>No matching requests.</p>
        ${filteredRows.map(r=>`<article class="record request-entry" data-search-date="${escapeText(r.date)}">
        <div class="details"><strong>${escapeText(owner(r).name)}</strong> <span class="tag state${r.stage}">${stages[r.stage]}</span>
        ${overdue(r)?'<span class="tag state0">Overdue</span>':''}
        <p>${escapeText(r.doc)} · ${escapeText(r.purpose)}</p><small>${escapeText(requestRef(r))} · ${pretty(r.date)} · ${escapeText(r.time)} · ${escapeText(owner(r).id)}</small>
        ${r.movedFrom && r.moveReason ? `<p>Moved from ${pretty(r.movedFrom)} · ${escapeText(r.moveReason)}</p>` : ''}</div>
        <div class="request-actions">
            ${r.stage===0?`<button class="btn-danger-outline btn-sm" data-reject="${r.id}">Reject</button>`:''}
            <button class="btn-primary btn-sm" data-request="${r.id}">${actions[r.stage]}</button>
        </div></article>`).join('')||
        `<p class="record">${all.length?'No requests match these filters.':filter?'No overdue pickups.':'No pickups scheduled.'}</p>`}`;
    const search = $('requestSearch');
    search.value = requestSearch;
    $('requestStageFilter').value = requestStage;
    $('appointmentDateFilter').value = requestDateFilter;
    const applyFilters = () => {
        requestStage = $('requestStageFilter').value;
        requestDateFilter = $('appointmentDateFilter').value;
        requests();
    };
    $('requestStageFilter').onchange = $('appointmentDateFilter').onchange = applyFilters;
    search.oninput = () => {
        requestSearch = search.value;
        const term = requestSearch.trim().toLowerCase();
        let matches = 0;
        $('work').querySelectorAll('.request-entry').forEach(entry => {
            entry.hidden = !(`${entry.querySelector('.details').textContent} ${entry.dataset.searchDate}`).toLowerCase().includes(term);
            if (!entry.hidden) matches++;
        });
        $('noMatches').hidden = !filteredRows.length || matches > 0;
    };
    search.oninput();
    $('work').querySelectorAll('[data-reject]').forEach(button => button.onclick=()=>rejectRequest(all.find(r=>r.id===button.dataset.reject)));
    $('overdueOnly').onclick = () => { filter = filter ? '' : 'overdue'; requests(); };
    if (canSuspend) $('suspend').onclick=changeDay;
    document.querySelectorAll('[data-request]').forEach(button=>{
        const row=rows.find(r=>r.id===button.dataset.request);
        const collecting = row.stage === 2;
        button.onclick=()=>processRequest(row);
    });
}

function rejectRequest(row) {
    if(!row)return;
    confirmEdit('Reject request?',`<p>${escapeText(owner(row).name)} · ${escapeText(row.doc)} · ${escapeText(requestRef(row))}</p><p>This releases the slot. The student will see your reason and can submit a new request.</p>`+reasonField('Reason for rejection'),'Reject request',async form=>{
        await adminCall('reject',{id:row.id,day:row.date,time:row.time,reason:form.get('reason')});
        data.requests=data.requests.filter(item=>item.id!==row.id);
        calendar();
        return 'Request rejected. The slot is available again.';
    },true);
}

function processRequest(row) {
    if(!row)return;
    const collecting=row.stage===2;
    const headings=['Accept request?','Mark ready for pickup?','Confirm document pickup?'];
    confirmEdit(headings[row.stage],`<p>${escapeText(owner(row).name)} · ${escapeText(row.user)}<br>${escapeText(row.doc)} · ${escapeText(row.purpose)}<br>${pretty(row.date)} · ${escapeText(row.time)}</p>${collecting?'<p>Confirm only after handing over the document. This closes the request and keeps it in the student’s history.</p><label>Actual pickup time (Philippines)<input type="datetime-local" name="pickedUpAt"></label><small>Leave blank for now, or enter an earlier handoff.</small>':''}`,collecting?'Confirm pickup':row.stage?'Confirm':'Accept',async form=>{
        if(collecting){await adminCall('collect',{id:row.id,day:row.date,time:row.time,pickedUpAt:form.get('pickedUpAt')||undefined});return 'Pickup confirmed. Request completed.'}
        await adminCall('advance',{id:row.id,stage:row.stage,day:row.date});return stages[row.stage+1];
    });
}

function accounts() {
    $('work').innerHTML=`<div class="bar"><h1>Account settings</h1><button id="add" class="btn-primary">＋ Add account</button></div>
        <input id="search" type="search" aria-label="Search accounts" placeholder="Search by name or student number">
        <div id="people"></div>`;
    $('add').onclick=()=>editUser();
    $('search').value=filter;
    $('search').oninput=e=>{filter=e.target.value;listUsers()};
    listUsers();
}
function listUsers() {
    const users=data.users.filter(u=>(u.name+' '+u.id).toLowerCase().includes(filter.trim().toLowerCase()));
    $('people').innerHTML=users.map(u=>`<article class="record">
        <div class="avatar">${escapeText(u.name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase())}</div>
        <div class="details"><strong>${escapeText(u.name)}</strong> <span class="tag state${u.locked?0:2}">${u.locked?'Locked':'Active'}</span>
        <p><code>${escapeText(u.id)}</code> · ${u.alumni?'Alumni':'Student'}</p></div>
        <div class="tools">${['Unlock','Reset password','Edit account','Delete'].map(action=>`
        <button class="icon-button" data-user="${escapeText(u.id)}" title="${action==='Unlock'&&!u.locked?'Already unlocked':action}" aria-label="${action} · ${escapeText(u.name)}"
        ${action==='Unlock'&&!u.locked?'disabled':''}>${icon(action==='Unlock' && u.locked ? 'Locked' : action)}</button>`).join('')}</div></article>`).join('')||'<p class="record">No matching accounts.</p>';
}
const newPassword = '<label>New student password<input type="password" name="password" required minlength="10" maxlength="72" autocomplete="new-password" placeholder="At least 10 characters"></label>';

function accountDialog(action, title, content, submit, id) {
    confirmEdit(title, content + `
        <label>Your admin password<input type="password" required name="adminPassword" autocomplete="off"></label>`,
        submit, async form => {
            const fields = { id, adminPassword: form.get('adminPassword') };
            if (action === 'edit' || action === 'add') {
                fields.id = form.get('number');
                fields.name = form.get('name').trim();
                fields.email = form.get('email').trim();
                fields.alumni = form.get('type') === 'Alumni';
            }
            if (form.has('password')) fields.password = form.get('password');
            await adminCall(action, fields);
            if (action === 'add') filter = '';
            return { add:'Account added', edit:'Account saved', unlock:'Account unlocked',
                reset:'Password reset and account unlocked', delete:'Account deleted' }[action];
        }, action === 'delete');
}

function editUser(user) {
    accountDialog(user?'edit':'add', user?'Edit account':'Add account', `
        <label>Full name<input name="name" required maxlength="255" value="${escapeText(user?.name||'')}"></label>
        <label>Student number<input name="number" required pattern="[0-9]{4}-[0-9]{5,6}" placeholder="2026-00001" value="${escapeText(user?.id||'')}" ${user?'readonly':''}></label>
        <label>Email<input name="email" type="email" required maxlength="255" value="${escapeText(user?.email||'')}"></label>
        <label>Account type<select name="type"><option>Student</option><option ${user?.alumni?'selected':''}>Alumni</option></select></label>
        ${user?'':newPassword}`, 'Save account', user?.id);
}

$('work').addEventListener('click',e=>{
    const button=e.target.closest('[data-user]');
    if(!button || button.disabled) return;
    const u=data.users.find(user=>user.id===button.dataset.user);
    const name=escapeText(u.name)+' ('+escapeText(u.id)+')';
    switch(button.title) {
        case 'Edit account': return editUser(u);
        case 'Unlock': return accountDialog('unlock','Unlock account?',`<p>Clear failed attempts for ${name}?</p>`,'Unlock',u.id);
        case 'Reset password': return accountDialog('reset','Reset password?',`<p>Unlock ${name} and end their current session.</p>`+newPassword,'Reset password',u.id);
        case 'Delete': return accountDialog('delete','Delete account?',`<p>Permanently remove ${name}? Accounts with request history cannot be deleted.</p>`,'Delete',u.id);
    }
});
