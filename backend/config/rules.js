// Keep HOLIDAYS and PROCESSING_DAYS in sync with js/app.js
// Finals demo: one working day. Standard lead times are 5, 5 and 3 respectively.
const PROCESSING_DAYS = { 'Student Registration Form': 1, 'Certificate of Enrollment': 1, 'Grade Slip': 1 };
const TIME_SLOTS = ['08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM'];
const HOLIDAYS = ['2026-12-08', '2026-12-24', '2026-12-25', '2026-12-30', '2026-12-31', '2027-01-01'];

const manilaDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(d);

function isOpenDay(iso) {
    const d = new Date(`${iso}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) return false;
    return d.getUTCDay() !== 0 && d.getUTCDay() !== 6 && !HOLIDAYS.includes(iso);
}

function addWorkingDays(iso, days) {
    const d = new Date(`${iso}T00:00:00Z`);
    while (days > 0) {
        d.setUTCDate(d.getUTCDate() + 1);
        if (isOpenDay(d.toISOString().slice(0, 10))) days--;
    }
    return d.toISOString().slice(0, 10);
}

// Returns an error message, or null if the pickup date is bookable
function dateError(pickupDate, documentType, requestedOn = manilaDate()) {
    if (typeof pickupDate !== 'string' || !isOpenDay(pickupDate)) return 'Pickup is only available on non-holiday weekdays.';
    const ready = addWorkingDays(requestedOn, PROCESSING_DAYS[documentType] || 5);
    const earliest = ready > manilaDate() ? ready : manilaDate();
    return pickupDate < earliest ? `Earliest pickup date is ${earliest}.` : null;
}

module.exports = { PROCESSING_DAYS, TIME_SLOTS, manilaDate, dateError };
