const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization,content-type,x-session-id',
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
    'Cache-Control': 'no-store'
};
const json = (body = {}, status = 200) => Response.json(body, { status, headers });
const fail = (message, status = 400) => json({ message }, status);
const studentNumber = value => typeof value === 'string' && /^\d{4}-\d{5,6}$/.test(value);
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const encoder = new TextEncoder();

async function digest(token) {
    const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(token));
    return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2,'0')).join('');
}

async function read(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
}

async function allRows(query) {
    const rows = [];
    for (;;) {
        const batch = await read(query.range(rows.length, rows.length + 499));
        rows.push(...batch);
        if (batch.length < 500) return rows;
    }
}

async function closures(db, details = false) {
    const rows = await allRows(db.from('suspended_days').select('pickup_date,reason').order('pickup_date'));
    return details ? rows : rows.map(row => row.pickup_date);
}

async function dashboard(db, username, today) {
    const [students, appointments, closed, collected] = await Promise.all([
        allRows(db.from('students').select('student_number,full_name,email,is_alumni,failed_login_attempts').order('student_number')),
        allRows(db.from('appointments').select('id,student_number,document_type,purpose,pickup_time,pickup_date,status,created_at,moved_from,move_reason')
            .in('status', ['Pending','approved','Processing','Ready for Pickup']).order('id')),
        closures(db, true),
        // Early collections still count toward the database's daily limit.
        allRows(db.from('appointments').select('pickup_date').eq('status','Completed')
            .gte('pickup_date', today).order('id'))
    ]);
    const completedCounts = {};
    for (const { pickup_date } of collected) {
        completedCounts[pickup_date] = (completedCounts[pickup_date] || 0) + 1;
    }
    return json({
        username, completedCounts, closed: closed.map(row => row.pickup_date),
        reasons: Object.fromEntries(closed.map(row => [row.pickup_date, row.reason])),
        users: students.map(s => ({
            id: s.student_number, name: s.full_name, email: s.email, alumni: !!s.is_alumni,
            locked: s.failed_login_attempts >= 3
        })),
        requests: appointments.map(a => ({
            id: a.id, createdAt: a.created_at, user: a.student_number, doc: a.document_type, purpose: a.purpose,
            time: a.pickup_time, date: a.pickup_date,
            movedFrom: a.moved_from, moveReason: a.move_reason,
            stage: a.status === 'Pending' ? 0 : a.status === 'Ready for Pickup' ? 2 : 1
        }))
    });
}

async function changeAccount(db, body, username, session) {
    const { action, adminPassword, id, password, name, email, alumni } = body;
    if (typeof adminPassword !== 'string' || !adminPassword || !await read(db.rpc('verify_portal_admin', {
        p_name: username, p_password: adminPassword, p_session: session, p_login: false
    }))) return fail('Check your admin password. After five failed attempts, wait ten minutes.', 403);
    if (!studentNumber(id)) return fail('Invalid student number.');
    if (action === 'delete') {
        await read(db.rpc('delete_unused_student', { p_number: id }));
        return json();
    }
    const changes = {};
    if (action === 'edit' || action === 'add') {
        if (typeof name !== 'string' || !name.trim() || name.length > 255 || typeof alumni !== 'boolean' ||
            typeof email !== 'string' || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return fail('Enter a name, email address and account type.');
        }
        Object.assign(changes, { full_name: name.trim(), email, is_alumni: alumni });
    }
    if (action === 'add' || action === 'reset') {
        if (typeof password !== 'string' || password.trim().length < 10 || encoder.encode(password).length > 72) {
            return fail('Use at least 10 characters and at most 72 bytes for the student password.');
        }
        changes.password = await read(db.rpc('student_password_hash', { p_password: password }));
        changes.active_session_id = null;
    }
    if (action === 'unlock' || action === 'reset') changes.failed_login_attempts = 0;
    const query = action === 'add'
        ? db.from('students').insert({ student_number: id, ...changes })
        : db.from('students').update(changes).eq('student_number', id);
    await read(query.select('student_number').single());
    return json();
}

// Render verifies the signed student session and requires an exact owner match.
// The preview can queue pending requests before Render switches to manual approval.
async function book(db, rules, body, authorization) {
    const { student, documentType, pickupDate, pickupTime, purpose } = body;
    if (!studentNumber(student) || !authorization) return fail('Please sign in again.', 401);
    if (typeof documentType !== 'string' || !Object.hasOwn(rules.PROCESSING_DAYS, documentType) ||
        !rules.TIME_SLOTS.includes(pickupTime) || typeof purpose !== 'string' || !purpose.trim() || purpose.trim().length > 200) {
        return fail('Check the document, purpose and time slot.');
    }
    const invalid = rules.dateError(pickupDate, documentType);
    if (invalid) return fail(invalid);
    const check = await fetch('https://websys-final-project.onrender.com/api/appointments/' + student, {
        headers: { Authorization: authorization }, redirect: 'error', signal: AbortSignal.timeout(30000)
    });
    if ([401,403].includes(check.status)) return fail('Please sign in again.', 401);
    if (!check.ok || !Array.isArray(await check.json())) return fail('Student service unavailable.', 503);
    return json(await read(db.from('appointments').insert({
        student_number: student, document_type: documentType, purpose: purpose.trim(),
        pickup_time: pickupTime, pickup_date: pickupDate, status: 'Pending'
    }).select().single()), 201);
}

async function route(db, rules, body, authorization, adminClient) {
    const { action, username, password, id, stage, day, moves } = body;
    if (action === 'closureDetails') return json(await closures(db, true));
    if (action === 'closures') return json(await closures(db));
    if (action === 'book') return book(db, rules, body, authorization);
    if (action === 'login') {
        const token = crypto.randomUUID() + crypto.randomUUID();
        if (typeof username !== 'string' || typeof password !== 'string' || !password ||
            !await read(db.rpc('verify_portal_admin', {
                p_name: username, p_password: password, p_session: await digest(token), p_login: true
            }))) return fail('Check your admin credentials. After five failed attempts, wait ten minutes.', 401);
        return json({ token });
    }

    const token = authorization?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1];
    if (!token) return fail('Admin login required.', 401);
    const session = await digest(token);
    const admin = await read(db.from('portal_admins').select('username')
        .eq('session_hash', session).gt('expires_at', new Date().toISOString()).maybeSingle());
    if (!admin) return fail('Admin session expired.', 401);

    // Never share audit headers between simultaneous requests.
    if (['add','edit','unlock','reset','delete','reject','advance','collect','suspend','resume'].includes(action)) {
        db = adminClient({ 'x-portal-session': session, 'x-portal-action': action });
    }
    // The previous dashboard has no reason field. Remove this fallback once it is retired.
    const reason = action === 'suspend' && !Object.hasOwn(body, 'reason')
        ? 'MISO suspended processing for this date.'
        : typeof body.reason === 'string' ? body.reason.trim() : '';
    if (['reject','suspend'].includes(action) && (!reason || reason.length > 240)) {
        return fail('Enter a reason of 1 to 240 characters.');
    }
    if (action === 'logout') {
        await read(db.from('portal_admins').update({ session_hash: null, expires_at: null }).eq('session_hash', session));
    } else if (action === 'activity') {
        return json(await allRows(db.rpc('read_admin_activity', { p_session: session }).order('id', { ascending: false })));
    } else if (action === 'history') {
        // The database independently verifies this session hash and its expiry.
        return json(await allRows(db.rpc('admin_request_history', { p_session: session }).order('id')));
    } else if (action === 'state') {
        return dashboard(db, admin.username, rules.manilaDate());
    } else if (['add','edit','unlock','reset','delete'].includes(action)) {
        return changeAccount(db, body, admin.username, session);
    } else if (action === 'collect') {
        if (!uuid(id) || !rules.isOpenDay(day) || !rules.TIME_SLOTS.includes(body.time)) return fail('Invalid pickup.');
        const changes = { status: 'Completed' };
        if (body.pickedUpAt !== undefined) {
            const local = body.pickedUpAt;
            if (typeof local !== 'string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(local) ||
                !Number.isFinite(Date.parse(local + 'Z')) || new Date(local + 'Z').toISOString().slice(0,16) !== local) {
                return fail('Enter a valid pickup date and time.');
            }
            changes.closed_at = local + ':00+08:00';
        }
        await read(db.from('appointments').update(changes)
            .eq('id', id).eq('pickup_date', day).eq('pickup_time', body.time)
            .eq('status', 'Ready for Pickup').select('id').single());
    } else if (action === 'reject') {
        if (!uuid(id) || !rules.isOpenDay(day) || !rules.TIME_SLOTS.includes(body.time)) return fail('Invalid request.');
        await read(db.from('appointments').update({ status: 'Cancelled', rejection_reason: reason })
            .eq('id', id).eq('pickup_date', day).eq('pickup_time', body.time)
            .eq('status', 'Pending').select('id').single());
    } else if (action === 'advance') {
        if (!uuid(id) || ![0,1].includes(stage) || !rules.isOpenDay(day)) return fail('Invalid request.');
        await read(db.from('appointments').update({ status: stage ? 'Ready for Pickup' : 'Processing' })
            .eq('id', id).eq('pickup_date', day).in('status', stage ? ['Processing','approved'] : ['Pending'])
            .select('id').single());
    } else if (action === 'suspend' || action === 'resume') {
        const last = rules.calendarLimit();
        if (!rules.isOpenDay(day) || day < rules.manilaDate() || day > last) return fail('Choose a current or future working day.');
        if (action === 'resume') {
            await read(db.from('suspended_days').delete().eq('pickup_date', day).select('pickup_date').single());
        } else {
            if (!Array.isArray(moves) || moves.length > 10 || !moves.every(m => uuid(m?.id) &&
                rules.isOpenDay(m.destination) && m.destination > day && m.destination <= last)) return fail('Invalid pickup moves.');
            await read(db.rpc('suspend_pickup_day', { p_day: day, p_moves: moves, p_reason: reason }));
        }
    } else return fail('Unknown action.');
    return json();
}

export function portalHandler(db, rules, adminClient = () => db) {
    return async request => {
        if (request.method === 'OPTIONS') return new Response(null, { headers });
        if (request.method !== 'POST') return fail('POST required.', 405);
        const body = await request.json().catch(() => null);
        if (typeof body?.action !== 'string') return fail('Invalid request.');
        try {
            return await route(db, rules, body, request.headers.get('Authorization'), adminClient);
        } catch (error) {
            if (error.message === 'ADMIN_SESSION_EXPIRED') return fail('Admin session expired.', 401);
            if (error.message === 'DUPLICATE_REQUEST') {
                return json({ code: 'DUPLICATE_REQUEST', message: 'This document and purpose already have an open request. Check My Requests or reschedule it in Appointments.' }, 409);
            }
            if (error.message === 'INVALID_PICKUP_TIME') return fail('Pickup must be between the request time and now.');
            if (error.message === 'ACCOUNT_HAS_REQUESTS') return fail('Accounts with request history cannot be deleted.', 409);
            if (error.code === '23505') return fail('That account or suspension already exists.', 409);
            if (['DAY_FULL','DAY_SUSPENDED'].includes(error.message)) return fail('This date is full or suspended. Choose another day.', 409);
            if (error.code === 'PGRST116' || ['STALE_DAY','ACCOUNT_MISSING'].includes(error.message)) {
                return fail('The record has changed. Refresh and try again.', 409);
            }
            console.error('Portal operation failed', error.code || error.name);
            return fail('Service unavailable. Please try again shortly.', 503);
        }
    };
}
