const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');

function unavailable(res) {
    return res.status(503).json({ message: 'Account service unavailable. Please try again shortly.' });
}

async function authenticateToken(req, res, next) {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return res.status(401).json({ message: 'Please sign in.' });

    try {
        req.user = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch {
        return res.status(401).json({ code: 'INVALID_TOKEN', message: 'Session expired. Please sign in again.' });
    }

    const { studentNumber, sessionId } = req.user;
    const header = req.headers['x-session-id'];
    if (!studentNumber || !sessionId || (header && header !== sessionId)) {
        return res.status(401).json({ message: 'Invalid session. Please sign in again.' });
    }

    try {
        const { data, error } = await supabase.from('students')
            .select('active_session_id').eq('student_number', studentNumber).maybeSingle();
        if (error) return unavailable(res);
        if (!data || data.active_session_id !== sessionId) {
            return res.status(401).json({ code: 'SESSION_REPLACED', message: 'This session has ended. Please sign in again.' });
        }
    } catch {
        return unavailable(res);
    }
    next();
}

module.exports = { authenticateToken, unavailable };
