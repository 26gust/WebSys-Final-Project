const express = require('express');
const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const { sendApprovalEmail } = require('../utils/email');
const { PROCESSING_DAYS, TIME_SLOTS, manilaDate, dateError } = require('../config/rules');
const router = express.Router();

// Middleware to verify JWT and active browser session
const authenticateToken = async (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];
    const sessionId = req.headers['x-session-id'];

    if (!token) {
        return res.status(401).json({ message: 'Access denied' });
    }

    try {
        const verified = jwt.verify(token, process.env.JWT_SECRET);
        req.user = verified;

        const effectiveSessionId = sessionId || verified.sessionId;
        if (!effectiveSessionId) {
            return res.status(401).json({
                code: 'SESSION_REPLACED',
                message: 'Logged in on another browser.'
            });
        }

        const { data: student, error } = await supabase
            .from('students')
            .select('active_session_id')
            .eq('student_number', verified.studentNumber)
            .single();

        if (error || !student || student.active_session_id !== effectiveSessionId) {
            return res.status(401).json({
                code: 'SESSION_REPLACED',
                message: 'Logged in on another browser.'
            });
        }

        next();
    } catch (error) {
        res.status(403).json({ message: 'Invalid token' });
    }
};

const sendError = (res, error, fallback) => {
    if (String(error?.message).includes('DAY_FULL')) {
        return res.status(409).json({ message: 'That date is fully booked. Please choose another.' });
    }
    console.error(fallback, error);
    res.status(500).json({ message: fallback });
};

// Active bookings per date, for all students (counts only)
router.get('/availability', authenticateToken, async (req, res) => {
    const { data, error } = await supabase
        .from('appointments')
        .select('pickup_date')
        .gte('pickup_date', manilaDate())
        .neq('status', 'Cancelled');
    if (error) return sendError(res, error, 'Failed to load availability');
    const counts = {};
    data.forEach(a => { counts[a.pickup_date] = (counts[a.pickup_date] || 0) + 1; });
    res.json(counts);
});

// Create appointment (approved instantly when the date is available)
router.post('/', authenticateToken, async (req, res) => {
    const { pickupDate, pickupTime, documentType } = req.body;
    const purpose = String(req.body.purpose || '').trim();

    if (!Object.hasOwn(PROCESSING_DAYS, documentType)) return res.status(400).json({ message: 'Unknown document type' });
    if (!purpose || purpose.length > 200) return res.status(400).json({ message: 'Purpose must be 1 to 200 characters' });
    if (!TIME_SLOTS.includes(pickupTime)) return res.status(400).json({ message: 'Invalid time slot' });
    const invalid = dateError(pickupDate, documentType);
    if (invalid) return res.status(400).json({ message: invalid });

    const { data: appointment, error } = await supabase
        .from('appointments')
        .insert([{
            student_number: req.user.studentNumber,
            pickup_date: pickupDate,
            pickup_time: pickupTime,
            document_type: documentType,
            purpose,
            status: 'approved',
            created_at: new Date().toISOString()
        }])
        .select()
        .single();
    if (error) return sendError(res, error, 'Failed to create appointment');

    // Not awaited: a slow mail server must not delay approval
    sendApprovalEmail(req.user.email, { documentType, pickupDate, pickupTime });
    res.status(201).json(appointment);
});

// Get own appointments
router.get('/:studentNumber', authenticateToken, async (req, res) => {
    if (req.params.studentNumber !== req.user.studentNumber) {
        return res.status(403).json({ message: 'Not allowed' });
    }
    const { data, error } = await supabase
        .from('appointments')
        .select('*')
        .eq('student_number', req.user.studentNumber)
        .order('created_at', { ascending: false });
    if (error) return sendError(res, error, 'Failed to fetch appointments');
    res.json(data);
});

// Cancel or reschedule own appointment
router.patch('/:id', authenticateToken, async (req, res) => {
    const { status, pickupDate, pickupTime } = req.body;
    const { data: current } = await supabase
        .from('appointments')
        .select('*')
        .eq('id', req.params.id)
        .eq('student_number', req.user.studentNumber)
        .single();

    if (!current) return res.status(404).json({ message: 'Appointment not found' });
    if (['Cancelled', 'Completed'].includes(current.status)) {
        return res.status(409).json({ message: 'This request can no longer be changed' });
    }

    let changes;
    if (status === 'Cancelled') {
        changes = { status };
    } else if (status === undefined && TIME_SLOTS.includes(pickupTime)) {
        const created = String(current.created_at);
        const utc = /(Z|[+-]\d\d:\d\d)$/.test(created) ? created : `${created}Z`;
        const invalid = dateError(pickupDate, current.document_type, manilaDate(new Date(utc)));
        if (invalid) return res.status(400).json({ message: invalid });
        changes = { pickup_date: pickupDate, pickup_time: pickupTime };
    } else {
        return res.status(400).json({ message: 'Invalid update' });
    }

    const { data, error } = await supabase
        .from('appointments')
        .update(changes)
        .eq('id', current.id)
        .select()
        .single();
    if (error) return sendError(res, error, 'Failed to update appointment');
    res.json(data);
});

module.exports = router;
