const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');

// The test process uses a local stub and never needs project credentials.
process.env.JWT_SECRET = randomUUID();
process.env.SUPABASE_URL = 'https://test.invalid';
process.env.SUPABASE_KEY = 'test-only';
const db = require('../config/supabase');
const { authenticateToken } = require('../middleware/session');

async function check(t, lookup, header = 'current') {
    const query = {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => lookup
    };
    t.mock.method(db, 'from', () => query);
    const token = jwt.sign({ studentNumber: 'test', sessionId: 'current' }, process.env.JWT_SECRET);
    const req = { headers: { authorization: 'Bearer ' + token, 'x-session-id': header } };
    const res = {
        status(code) { this.code = code; return this; },
        json(body) { this.body = body; }
    };
    await authenticateToken(req, res, () => { res.code = 200; });
    return res;
}

test('a matching active session continues', async t => {
    const res = await check(t, { data: { active_session_id: 'current' } });
    assert.equal(res.code, 200);
});

test('the client header cannot replace the signed session', async t => {
    const res = await check(t, { data: { active_session_id: 'new' } }, 'new');
    assert.equal(res.code, 401);
});

test('a cleared session requires a new login', async t => {
    const res = await check(t, { data: { active_session_id: null } });
    assert.equal(res.code, 401);
    assert.equal(res.body.code, 'SESSION_REPLACED');
});

test('a failed database lookup is retryable and never grants access', async t => {
    const res = await check(t, { error: { message: 'unavailable' } });
    assert.equal(res.code, 503);
});
