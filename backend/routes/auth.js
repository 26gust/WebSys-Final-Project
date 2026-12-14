const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const { authenticateToken, unavailable } = require('../middleware/session');
const router = express.Router();

// Login
router.post('/login', async (req, res) => {
    const { studentNumber, password } = req.body || {};
    if (typeof studentNumber !== 'string' || !studentNumber.trim() || typeof password !== 'string' || !password) {
        return res.status(400).json({ message: 'Enter your student number and password.' });
    }

    try {
        const { data: user, error } = await supabase
            .from('students')
            .select('*')
            .eq('student_number', studentNumber)
            .maybeSingle();

        if (error) return unavailable(res);
        if (!user) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        const locked = { message: 'Account locked after 3 failed attempts. Visit the MISO office to reset it.' };
        const { data: attempt, error: attemptError } = await supabase
            .rpc('claim_login_attempt', { p_student: user.student_number });
        if (attemptError) return unavailable(res);
        if (attempt === null) return res.status(423).json(locked);

        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            if (attempt >= 3) return res.status(423).json(locked);
            return res.status(401).json({ message: `Invalid credentials. Attempts left: ${3 - attempt}` });
        }

        const sessionId = crypto.randomUUID();

        const { error: sessionError } = await supabase
            .from('students')
            .update({ active_session_id: sessionId, failed_login_attempts: 0 })
            .eq('student_number', user.student_number);

        if (sessionError) return unavailable(res);

        // Generate JWT
        const token = jwt.sign(
            { studentNumber: user.student_number, sessionId },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({
            token,
            sessionId,
            user: {
                studentNumber: user.student_number,
                fullName: user.full_name,
                email: user.email,
                isAlumni: user.is_alumni
            }
        });
    } catch {
        return unavailable(res);
    }
});

router.post('/logout', authenticateToken, async (req, res) => {
    try {
        // A concurrent sign-in may have replaced this session since authentication.
        const { error } = await supabase.from('students')
            .update({ active_session_id: null })
            .eq('student_number', req.user.studentNumber)
            .eq('active_session_id', req.user.sessionId);
        if (error) return unavailable(res);
        res.sendStatus(204);
    } catch {
        return unavailable(res);
    }
});

module.exports = router;
