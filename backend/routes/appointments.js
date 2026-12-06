const express = require('express');
const supabase = require('../config/supabase');
const { sendApprovalEmail } = require('../utils/email');
const router = express.Router();

// Middleware to verify JWT
const authenticateToken = (req, res, next) => {
    const token = req.headers['authorization']?.split(' ')[1];

    if (!token) {
        return res.status(401).json({ message: 'Access denied' });
    }

    try {
        const jwt = require('jsonwebtoken');
        const verified = jwt.verify(token, process.env.JWT_SECRET);
        req.user = verified;
        next();
    } catch (error) {
        res.status(403).json({ message: 'Invalid token' });
    }
};

// Create appointment
router.post('/', authenticateToken, async (req, res) => {
    const { studentNumber, pickupDate, documentType, purpose } = req.body;

    try {
        // Insert appointment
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

        // Send approval email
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

module.exports = router;
