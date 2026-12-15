// Both dashboards use the same read-only view. Students supply only their own rows.
function renderHistory(panel, rows, names) {
    const timestamp = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short'
    });
    const day = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
    const records = rows.filter(row => ['Completed', 'Cancelled'].includes(row.status))
        .map(row => row.rejection_reason ? { ...row, status: 'Rejected' } : row)
        .sort((a,b) => (Date.parse(b.closed_at) || 0) - (Date.parse(a.closed_at) || 0)
            || b.created_at.localeCompare(a.created_at));

    if (!panel.querySelector('.history-list')) {
        panel.innerHTML = `
            <h1 class="page-title">Transaction History</h1>
            <p class="page-subtitle">Completed, rejected and cancelled requests · Philippine time</p>
            <div class="history-filters">
                <select aria-label="Filter transactions">
                    <option value="">All transactions</option>
                    <option>Completed</option><option>Cancelled</option><option>Rejected</option>
                </select>
                <input type="search" aria-label="Search history" placeholder="Search by document, reference${names ? ' or student' : ''}">
            </div>
            <p class="history-count" role="status"></p>
            <div class="history-list"></div>
            <button class="btn-outline" type="button">Show more</button>`;
    }
    const search = panel.querySelector('input');
    const filter = panel.querySelector('select');
    const list = panel.querySelector('.history-list');
    const more = panel.querySelector('button');
    const add = (parent, tag, content, className = '') => {
        const element = document.createElement(tag);
        element.className = className;
        element.textContent = content;
        parent.append(element);
        return element;
    };

    let limit = Number(panel.dataset.limit) || 20;
    function draw() {
        panel.dataset.limit = limit;
        list.replaceChildren();
        const term = search.value.trim().toLowerCase();
        let matches = 0;
        for (const row of records) {
            if (filter.value && row.status !== filter.value) continue;
            const requested = requestDate(row.created_at);
            const ref = 'REQ-' + requested.slice(0,4) + '-' + row.id.slice(-4).toUpperCase();
            const student = names ? [names.get(row.student_number),row.student_number].filter(Boolean).join(' · ') : '';
            if (![student, ref, row.document_type, row.purpose].join(' ').toLowerCase().includes(term)) continue;
            if (++matches > limit) continue;
            const entry = add(list, 'article', '', 'history-row');
            const detail = add(entry, 'div', '');
            add(detail, 'strong', row.document_type);
            if (student) add(detail, 'p', student);
            add(detail, 'p', [ref, row.purpose].filter(Boolean).join(' · '));
            add(detail, 'p', 'Requested ' + day.format(new Date(requested)));
            add(detail, 'p', 'Scheduled for ' + day.format(new Date(row.pickup_date)) + ' · ' + row.pickup_time);
            if (row.rejection_reason) add(detail, 'p', 'Reason · ' + row.rejection_reason);
            const outcome = add(entry, 'div', '', 'history-outcome');
            add(outcome, 'span', row.status, 'status-badge status-' + row.status.toLowerCase());
            const label = row.status === 'Completed' ? 'Picked up' : row.status;
            add(outcome, 'p', row.closed_at ? label + ' ' + timestamp.format(new Date(row.closed_at)) : 'Time not recorded');
        }
        more.hidden = matches <= limit;
        panel.querySelector('.history-count').textContent = matches
            ? 'Showing ' + Math.min(matches, limit) + ' of ' + matches
            : records.length ? 'No matching transactions.' : 'No completed, rejected or cancelled requests yet.';
    }
    more.onclick = () => { limit += 20; draw(); };
    filter.onchange = search.oninput = () => { limit = 20; draw(); };
    draw();
}
