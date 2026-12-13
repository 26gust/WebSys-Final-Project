const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const router = express.Router();

// Login
router.post('/login', async (req, res) => {
    const { studentNumber, password } = req.body;

    try {
        const { data: user, error } = await supabase
            .from('students')
            .select('*')
            .eq('student_number', studentNumber)
            .single();

        console.log('LOGIN DEBUG:', { studentNumber, found: !!user, error });

        if (error || !user) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // Verify password
        const isValidPassword = await bcrypt.compare(password, user.password);
        if (!isValidPassword) {
            return res.status(401).json({ message: 'Invalid credentials' });
        }

        // Generate JWT
        const token = jwt.sign(
            { studentNumber: user.student_number, email: user.email },
            process.env.JWT_SECRET,
            { expiresIn: '24h' }
        );

        res.json({
            token,
            user: {
                studentNumber: user.student_number,
                fullName: user.full_name,
                email: user.email,
                isAlumni: user.is_alumni
            }
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Server error' });
    }
});

module.exports = router;
