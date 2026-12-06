const API_URL = 'https://websys-final-project.onrender.com/api';

// State
let currentUser = null;
let selectedDate = null;

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    checkAuth();
    initEventListeners();
});

function initEventListeners() {
    document.getElementById('loginForm').addEventListener('submit', handleLogin);
    document.getElementById('logoutBtn').addEventListener('click', handleLogout);
    document.getElementById('appointmentForm').addEventListener('submit', handleAppointment);
}

function checkAuth() {
    const user = localStorage.getItem('user');
    if (user) {
        currentUser = JSON.parse(user);
        showScreen('bookingScreen');
        loadUserData();
    } else {
        showScreen('loginScreen');
    }
}

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
}

async function handleLogin(e) {
    e.preventDefault();

    const studentNumber = document.getElementById('studentNumber').value;
    const password = document.getElementById('password').value;
    const errorEl = document.getElementById('loginError');

    try {
        const response = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentNumber, password })
        });

        const data = await response.json();

        if (response.ok) {
            currentUser = data.user;
            localStorage.setItem('user', JSON.stringify(currentUser));
            localStorage.setItem('token', data.token);
            showScreen('bookingScreen');
            loadUserData();
        } else {
            errorEl.textContent = data.message || 'Invalid credentials';
            errorEl.classList.add('show');
        }
    } catch (error) {
        errorEl.textContent = 'Connection error. Please try again.';
        errorEl.classList.add('show');
    }
}

function handleLogout() {
    localStorage.removeItem('user');
    localStorage.removeItem('token');
    currentUser = null;
    showScreen('loginScreen');
}

function loadUserData() {
    document.getElementById('userName').textContent = currentUser.fullName;
    generateCalendar();
    loadAppointments();
}

function generateCalendar() {
    const calendarEl = document.getElementById('calendar');
    calendarEl.innerHTML = '';

    const today = new Date();
    const months = 3;

    for (let m = 0; m < months; m++) {
        const currentMonth = new Date(today.getFullYear(), today.getMonth() + m, 1);

        // Month header
        const monthDiv = document.createElement('div');
        monthDiv.className = 'calendar-month';
        monthDiv.textContent = currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        calendarEl.appendChild(monthDiv);

        // Day headers
        const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        daysOfWeek.forEach(day => {
            const headerDiv = document.createElement('div');
            headerDiv.className = 'calendar-header';
            headerDiv.textContent = day;
            calendarEl.appendChild(headerDiv);
        });

        // Get first day and total days
        const firstDay = currentMonth.getDay();
        const lastDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();

        // Empty cells before first day
        for (let i = 0; i < firstDay; i++) {
            const emptyDiv = document.createElement('div');
            calendarEl.appendChild(emptyDiv);
        }

        // Days
        for (let day = 1; day <= lastDate; day++) {
            const date = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), day);
            const dayDiv = document.createElement('div');
            dayDiv.className = 'calendar-day';
            dayDiv.textContent = day;
            dayDiv.dataset.date = date.toISOString().split('T')[0];

            // Check if past
            if (date < today.setHours(0, 0, 0, 0)) {
                dayDiv.classList.add('disabled');
            }
            // Check if weekend (Sat=6, Sun=0)
            else if (date.getDay() === 0 || date.getDay() === 6) {
                dayDiv.classList.add('weekend');
            }
            // Random availability (spoofed as requested)
            else {
                const availability = getRandomAvailability();
                if (availability === 'full') {
                    dayDiv.classList.add('full');
                } else if (availability === 'almost') {
                    dayDiv.classList.add('almost-full');
                } else {
                    dayDiv.classList.add('available');
                    dayDiv.addEventListener('click', () => selectDate(dayDiv));
                }
            }

            calendarEl.appendChild(dayDiv);
        }
    }
}

function getRandomAvailability() {
    const rand = Math.random();
    if (rand < 0.1) return 'full';        // 10% red
    if (rand < 0.25) return 'almost';     // 15% yellow
    return 'available';                    // 75% green
}

function selectDate(dayEl) {
    // Remove previous selection
    document.querySelectorAll('.calendar-day.selected').forEach(d => d.classList.remove('selected'));

    // Select new date
    dayEl.classList.add('selected');
    selectedDate = dayEl.dataset.date;
    document.getElementById('selectedDate').value = selectedDate;
}

async function handleAppointment(e) {
    e.preventDefault();

    if (!selectedDate) {
        alert('Please select a pickup date');
        return;
    }

    const appointmentData = {
        studentNumber: currentUser.studentNumber,
        pickupDate: selectedDate,
        documentType: document.getElementById('documentType').value,
        purpose: document.getElementById('purpose').value
    };

    const token = localStorage.getItem('token');

    try {
        const response = await fetch(`${API_URL}/appointments`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify(appointmentData)
        });

        const data = await response.json();

        if (response.ok) {
            alert('Appointment booked successfully! Confirmation email sent.');
            document.getElementById('appointmentForm').reset();
            document.querySelectorAll('.calendar-day.selected').forEach(d => d.classList.remove('selected'));
            selectedDate = null;
            loadAppointments();
        } else {
            alert(data.message || 'Failed to book appointment');
        }
    } catch (error) {
        alert('Connection error. Please try again.');
    }
}

async function loadAppointments() {
    const token = localStorage.getItem('token');

    try {
        const response = await fetch(`${API_URL}/appointments/${currentUser.studentNumber}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });

        const appointments = await response.json();
        displayAppointments(appointments);
    } catch (error) {
        console.error('Failed to load appointments:', error);
    }
}

function displayAppointments(appointments) {
    const listEl = document.getElementById('appointmentsList');

    if (appointments.length === 0) {
        listEl.innerHTML = '<p style="color: #6c757d;">No appointments yet.</p>';
        return;
    }

    listEl.innerHTML = appointments.map(apt => `
        <div class="appointment-card">
            <div><strong>Document:</strong> ${apt.documentType}</div>
            <div><strong>Pickup Date:</strong> ${new Date(apt.pickupDate).toLocaleDateString()}</div>
            <div><strong>Purpose:</strong> ${apt.purpose}</div>
            <span class="appointment-status approved">Approved</span>
        </div>
    `).join('');
}
