const express = require('express');
const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const { sendApprovalEmail } = require('../utils/email');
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

// Create appointment
router.post('/', authenticateToken, async (req, res) => {
    const { studentNumber, pickupDate, documentType, purpose } = req.body;

    try {
        const { data: appointment, error } = await supabase
            .from('appointments')
            .insert([
                {
                    student_number: studentNumber,
                    pickup_date: pickupDate,
                    document_type: documentType,
                    purpose: purpose,
                    status: 'approved',
                    created_at: new Date().toISOString()
                }
            ])
            .select()
            .single();

        if (error) throw error;

        await sendApprovalEmail(req.user.email, {
            documentType,
            pickupDate
        });

        res.status(201).json(appointment);
    } catch (error) {
        console.error('Appointment creation error:', error);
        res.status(500).json({ message: 'Failed to create appointment' });
    }
});

// Get user appointments
router.get('/:studentNumber', authenticateToken, async (req, res) => {
    const { studentNumber } = req.params;

    try {
        const { data: appointments, error } = await supabase
            .from('appointments')
            .select('*')
            .eq('student_number', studentNumber)
            .order('created_at', { ascending: false });

        if (error) throw error;

        res.json(appointments);
    } catch (error) {
        console.error('Fetch appointments error:', error);
        res.status(500).json({ message: 'Failed to fetch appointments' });
    }
});

// Update appointment status (e.g., cancel request)
router.patch('/:id', authenticateToken, async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
        return res.status(400).json({ message: 'Status is required' });
    }

    try {
        const { data: appointment, error } = await supabase
            .from('appointments')
            .update({ status })
            .eq('id', id)
            .eq('student_number', req.user.studentNumber)
            .select()
            .single();

        if (error) throw error;

        if (!appointment) {
            return res.status(404).json({ message: 'Appointment not found' });
        }

        res.json(appointment);
    } catch (error) {
        console.error('Update appointment error:', error);
        res.status(500).json({ message: 'Failed to update appointment' });
    }
});

module.exports = router;
