import test from 'node:test';
import assert from 'node:assert/strict';
import { portalHandler } from '../portal-handler.mjs';

function fixture() {
    const writes = [];
    const checks = [];
    const db = {
        from(table) {
            const filters = [];
            const query = {
                select() { return this; },
                eq(key, value) { filters.push([key, value]); return this; },
                gt() { return this; },
                in(key, values) { writes.at(-1).expected = values; return this; },
                update(fields) { writes.push({ table, fields, filters }); return this; },
                single() { return { data: {} }; },
                maybeSingle() { return { data: { username: 'tester' } }; }
            };
            return query;
        },
        rpc(name, args) {
            if (name !== 'verify_portal_admin') throw Error('Unexpected operation');
            checks.push(args);
            return { data: args.p_password === 'correct' };
        }
    };
    const handle = portalHandler(db, { isOpenDay: () => true, TIME_SLOTS: ['10:00 AM'] });
    async function send(action, fields = {}, token = 'a'.repeat(72)) {
        return handle(new Request('https://local.test/', {
            method: 'POST', headers: { authorization: 'Bearer ' + token },
            body: JSON.stringify({ action, ...fields })
        }));
    }
    return { send, checks, writes };
}

test('student tokens cannot access the admin dashboard', async () => {
    const { send } = fixture();
    assert.equal((await send('state', {}, 'student.jwt.token')).status, 401);
});

test('every account change requires a separate admin password check', async () => {
    const { send, writes, checks } = fixture();
    const id = '2025-00001';
    for (const action of ['add','edit','unlock','reset','delete']) {
        assert.equal((await send(action, { id })).status, 403);
        assert.equal((await send(action, { id, adminPassword: 'wrong' })).status, 403);
    }
    assert.equal(writes.length, 0);
    assert.equal((await send('unlock', { id, adminPassword: 'correct' })).status, 200);
    assert.equal((await send('unlock', { id })).status, 403);
    assert.equal(checks.length, 6);
    assert.ok(checks.every(c => !c.p_login && c.p_name === 'tester' && c.p_session.length === 64));
    assert.deepEqual(writes, [{ table: 'students', fields: { failed_login_attempts: 0 }, filters: [['student_number',id]] }]);
});

test('approval and preparation use separate conditional updates', async () => {
    const { send, writes } = fixture();
    const id = crypto.randomUUID();
    const day = '2027-01-05';
    for (const stage of [0,1,2]) {
        const response = await send('advance', { id, stage, day });
        assert.equal(response.status, stage === 2 ? 400 : 200);
    }
    const filters = [['id', id], ['pickup_date', day]];
    assert.deepEqual(writes, [
        { filters, table: 'appointments', fields: { status: 'Processing' }, expected: ['Pending'] },
        { filters, table: 'appointments', fields: { status: 'Ready for Pickup' }, expected: ['Processing','approved'] }
    ]);
});

test('pickup requires an admin and the same ready request and schedule', async () => {
    const { send, writes } = fixture();
    const pickup = { id: crypto.randomUUID(), day: '2026-09-01', time: '10:00 AM' };
    assert.equal((await send('collect', pickup, 'student.token')).status, 401);
    assert.equal((await send('collect', { ...pickup, time: null })).status, 400);
    assert.equal((await send('collect', pickup)).status, 200);
    assert.deepEqual(writes, [{ table: 'appointments', fields: { status: 'Completed' }, filters: [
        ['id', pickup.id], ['pickup_date', pickup.day], ['pickup_time', pickup.time], ['status', 'Ready for Pickup']
    ]}]);
});

test('transaction history requires a valid admin session before any history query', async () => {
    const { send } = fixture();
    for (const token of ['', 'student.jwt.token']) {
        assert.equal((await send('history', {}, token)).status, 401);
    }
    const expired = portalHandler({
        from(table) {
            assert.equal(table, 'portal_admins');
            return { select() { return this; }, eq() { return this; }, gt() { return this; }, maybeSingle: () => ({ data: null }) };
        }
    }, {});
    const result = await expired(new Request('https://local.test/', {
        method: 'POST', headers: { authorization: 'Bearer ' + 'a'.repeat(72) },
        body: JSON.stringify({ action: 'history' })
    }));
    assert.equal(result.status, 401);
});

test('an earlier handoff uses Philippine time and rejects invalid dates', async () => {
    const { send, writes } = fixture();
    const fields = { id: crypto.randomUUID(), day: '2026-09-01', time: '10:00 AM' };
    assert.equal((await send('collect', { ...fields, pickedUpAt: '2026-02-31T10:15' })).status, 400);
    assert.equal((await send('collect', { ...fields, pickedUpAt: '2026-09-01T10:15' })).status, 200);
    assert.equal(writes[0].fields.closed_at, '2026-09-01T10:15:00+08:00');
});

test('staff must explain rejections and suspensions, and only pending requests can be rejected', async () => {
    const { send, writes } = fixture();
    const slot = { id: crypto.randomUUID(), day: '2027-01-05', time: '10:00 AM' };
    for (const action of ['reject','suspend']) {
        for (const reason of ['   ', 'a'.repeat(241)]) {
            assert.equal((await send(action, { ...slot, reason })).status, 400);
        }
    }
    for (const action of ['reject','activity','suspend']) {
        assert.equal((await send(action, slot, 'student.token')).status, 401);
    }
    assert.equal((await send('reject', { ...slot, reason: ' Missing details ' })).status, 200);
    assert.deepEqual(writes, [{ table: 'appointments', fields: { status: 'Cancelled', rejection_reason: 'Missing details' },
        filters: [['id',slot.id], ['pickup_date',slot.day], ['pickup_time',slot.time], ['status','Pending']] }]);
});
