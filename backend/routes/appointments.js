const express = require('express');
const { authenticateToken } = require('../middleware/session');
const supabase = require('../config/supabase');
const { PROCESSING_DAYS, TIME_SLOTS, manilaDate, requestDate, dateError } = require('../config/rules');
const router = express.Router();

const sendError = (res, error, fallback) => {
    if (error?.message === 'DUPLICATE_REQUEST') {
        return res.status(409).json({ code: 'DUPLICATE_REQUEST', message: 'This document and purpose already have an open request. Check My Requests or reschedule it in Appointments.' });
    }
    if (String(error?.message).includes('DAY_SUSPENDED')) return res.status(409).json({ message: 'Processing is suspended for this day.' });
    if (String(error?.message).includes('DAY_FULL')) {
        return res.status(409).json({ message: 'That date is fully booked. Please choose another.' });
    }
    console.error(fallback, error.code);
    res.status(503).json({ message: fallback + '. Please try again shortly.' });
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

// Create appointment (reserve a slot pending admin approval)
router.post('/', authenticateToken, async (req, res) => {
    const { pickupDate, pickupTime, documentType } = req.body || {};
    const purpose = typeof req.body?.purpose === 'string' ? req.body.purpose.trim() : '';

    if (typeof documentType !== 'string' || !Object.hasOwn(PROCESSING_DAYS, documentType)) return res.status(400).json({ message: 'Unknown document type' });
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
            status: 'Pending',
            created_at: new Date().toISOString()
        }])
        .select()
        .single();
    if (error) return sendError(res, error, 'Failed to create appointment');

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
    const { status, pickupDate, pickupTime } = req.body || {};
    const { data: current, error: lookupError } = await supabase
        .from('appointments')
        .select('*')
        .eq('id', req.params.id)
        .eq('student_number', req.user.studentNumber)
        .maybeSingle();

    if (lookupError) return sendError(res, lookupError, 'Failed to load appointment');
    if (!current) return res.status(404).json({ message: 'Appointment not found' });
    if (['Cancelled', 'Completed'].includes(current.status)) {
        return res.status(409).json({ message: 'This request can no longer be changed' });
    }

    const { expectedDate, expectedTime } = req.body;
    if ((expectedDate !== undefined && current.pickup_date !== expectedDate) ||
        (expectedTime !== undefined && current.pickup_time !== expectedTime)) {
        return res.status(409).json({ message: 'The pickup schedule changed. Review it and try again.' });
    }

    let changes;
    if (status === 'Cancelled') {
        changes = { status };
    } else if (status === undefined && TIME_SLOTS.includes(pickupTime)) {
        const invalid = dateError(pickupDate, current.document_type, requestDate(current.created_at), pickupTime);
        if (invalid) return res.status(400).json({ message: invalid });
        changes = { pickup_date: pickupDate, pickup_time: pickupTime };
    } else {
        return res.status(400).json({ message: 'Invalid update' });
    }

    const { data, error } = await supabase
        .from('appointments')
        .update(changes)
        .eq('id', current.id)
        .eq('student_number', req.user.studentNumber)
        .eq('status', current.status)
        .eq('pickup_date', current.pickup_date)
        .eq('pickup_time', current.pickup_time)
        .select()
        .maybeSingle();
    if (error) return sendError(res, error, 'Failed to update appointment');
    if (!data) return res.status(409).json({ message: 'Request changed. Refresh and try again.' });
    res.json(data);
});

module.exports = router;
