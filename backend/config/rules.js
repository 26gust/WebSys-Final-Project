// Public scheduling rules loaded by both the static portal and Express. No secrets here.
const CALENDAR_MONTHS = 48;
const MAX_BOOKINGS_PER_DAY = 10; // Also enforced by appointments_daily_limit in PostgreSQL.
const PROCESSING_DAYS = { 'Student Registration Form': 1, 'Certificate of Enrollment': 1, 'Grade Slip': 1 };
const TIME_SLOTS = ['08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM', '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM'];

// Annual demo closures. Check new proclamations for moves and one-off dates.
const annualClosures = {
    '01-01': "New Year's Day",
    '04-09': 'Araw ng Kagitingan',
    '05-01': 'Labor Day',
    '06-12': 'Independence Day',
    '08-21': 'Ninoy Aquino Day',
    '11-01': "All Saints' Day",
    '11-30': 'Bonifacio Day',
    '12-08': 'Feast of the Immaculate Conception',
    '12-25': 'Christmas Day',
    '12-30': 'Rizal Day',
    '12-31': 'Last Day of the Year'
};
const specialClosures = {
    '2026-02-17': 'Chinese New Year',
    '2026-04-02': 'Maundy Thursday',
    '2026-04-03': 'Good Friday',
    '2026-04-04': 'Black Saturday',
    '2026-11-02': "All Souls' Day",
    '2026-12-24': 'Christmas Eve',
    // Proclamation 1427. February 25 is a working day.
    '2027-02-06': 'Chinese New Year',
    '2027-03-25': 'Maundy Thursday',
    '2027-03-26': 'Good Friday',
    '2027-03-27': 'Black Saturday',
    '2027-11-02': "All Souls' Day",
    '2027-12-24': 'Christmas Eve'
};

function holidayNameFor(iso) {
    const monthDay = iso.slice(5);
    if (monthDay >= '08-25' && monthDay <= '08-31' && new Date(iso).getUTCDay() === 1) {
        return 'National Heroes Day';
    }
    return specialClosures[iso] || annualClosures[monthDay];
}

const manilaDate = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(d);

// The schema stores UTC creation timestamps without a time zone.
function requestDate(timestamp) {
    if (!timestamp) return '';
    const date = String(timestamp);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    const utc = /(Z|[+-]\d\d:\d\d)$/.test(date) ? date : date + 'Z';
    return manilaDate(new Date(utc));
}

function calendarLimit(today = manilaDate()) {
    const [year, month] = today.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1 + CALENDAR_MONTHS, 0)).toISOString().slice(0, 10);
}

function isWeekend(iso) {
    const weekday = new Date(iso).getUTCDay();
    return weekday === 0 || weekday === 6;
}

function isOpenDay(iso) {
    if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
    const d = new Date(iso);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso &&
        !isWeekend(iso) && !holidayNameFor(iso);
}

function earliestPickup(documentType, requestedOn = manilaDate()) {
    let days = PROCESSING_DAYS[documentType] ?? 5;
    const d = new Date(requestedOn);
    while (days > 0) {
        d.setUTCDate(d.getUTCDate() + 1);
        if (isOpenDay(d.toISOString().slice(0, 10))) days--;
    }
    return d.toISOString().slice(0, 10);
}

function pickupStart(iso, time) {
    const hour = parseInt(time, 10) + (time.endsWith('PM') ? 12 : 0);
    return Date.parse(`${iso}T${String(hour).padStart(2, '0')}:00:00+08:00`);
}

function isOverdue(iso, time, status, now = Date.now()) {
    return !['Cancelled', 'Completed'].includes(status) && TIME_SLOTS.includes(time) &&
        now >= pickupStart(iso, time) + 3600000;
}

function duplicateRequest(rows, type, purpose) {
    const normalize = value => value.trim().replace(/\s+/g, ' ').toLowerCase();
    return rows.find(row => !['Completed','Cancelled'].includes(row.status) &&
        row.document_type === type && normalize(row.purpose) === normalize(purpose));
}

function dateError(iso, documentType, requestedOn, time, now = new Date()) {
    const today = manilaDate(now);
    if (!isOpenDay(iso)) return 'Pickup is only available on non-holiday weekdays.';
    const last = calendarLimit(today);
    if (iso > last) return `Latest pickup date is ${last}.`;
    const ready = earliestPickup(documentType, requestedOn || today);
    const earliest = ready > today ? ready : today;
    if (iso < earliest) return `Earliest pickup date is ${earliest}.`;
    if (iso === today && time) {
        if (pickupStart(iso, time) <= now) return 'Choose a pickup time that has not started yet.';
    }
    return null;
}

if (typeof module !== 'undefined') {
    module.exports = { isOverdue, duplicateRequest, PROCESSING_DAYS, TIME_SLOTS, manilaDate, requestDate, dateError, calendarLimit, earliestPickup, holidayNameFor };
}

if (typeof Deno !== 'undefined') {
    globalThis.portalRules = { PROCESSING_DAYS, TIME_SLOTS, manilaDate, dateError, calendarLimit, isOpenDay };
}
