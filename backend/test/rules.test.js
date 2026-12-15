const test = require('node:test');
const assert = require('node:assert/strict');
const {
    PROCESSING_DAYS, requestDate, earliestPickup, calendarLimit, dateError, holidayNameFor
} = require('../config/rules');

const now = new Date('2026-12-15T10:00:00+08:00');
const check = (date, requestedOn, time) => dateError(date, 'Grade Slip', requestedOn, time, now);

test('the same UTC creation time gives the same Manila request date with or without a zone', () => {
    for (const suffix of ['', 'Z', '+00:00']) {
        assert.equal(requestDate('2026-12-14T16:00:00' + suffix), '2026-12-15');
    }
});

test('all demo documents take one working day, skipping holidays and weekends', () => {
    for (const type of Object.keys(PROCESSING_DAYS)) {
        assert.equal(earliestPickup(type, '2026-12-23'), '2026-12-28');
        assert.equal(earliestPickup(type, '2027-03-24'), '2027-03-29');
    }
    assert.equal(holidayNameFor('2027-08-30'), 'National Heroes Day');
    assert.equal(check('2027-02-25'), null);
});

test('new pickups must be valid dates after today within the 48-month calendar', () => {
    for (const invalid of [undefined, '2026-12-15', '2026-12-19', '2026-12-24', '2027-02-29', '2030-12-02']) {
        assert.ok(check(invalid));
    }
    assert.equal(check('2026-12-16'), null);
    assert.equal(calendarLimit('2026-12-15'), '2030-11-30');
    assert.equal(check('2030-11-29'), null);
});

test('older requests can move to today only before the pickup window starts', () => {
    const move = time => check('2026-12-15', '2026-12-14', time);
    assert.ok(move('09:00 AM'));
    assert.ok(move('10:00 AM'));
    assert.equal(move('11:00 AM'), null);
    assert.equal(move('01:00 PM'), null);
});

const { isOverdue, duplicateRequest } = require('../config/rules');

test('overdue starts at the end of the Manila pickup hour, even across noon', () => {
    const missed = (time, status, when) => isOverdue('2026-12-15', time, status, Date.parse(when));
    assert.equal(missed('11:00 AM', 'Processing', '2026-12-15T03:59:59Z'), false);
    assert.equal(missed('11:00 AM', 'Processing', '2026-12-15T04:00:00Z'), true);
    assert.equal(missed('04:00 PM', 'Ready for Pickup', '2026-12-15T09:00:00Z'), true);
    for (const status of ['Cancelled','Completed']) {
        assert.equal(missed('10:00 AM', status, '2026-12-16T04:00:00Z'), false);
    }
});

test('open duplicates match across dates, capitalization and whitespace', () => {
    const row = { document_type:'Grade Slip', purpose:'   My  record  ', status:'Pending' };
    const duplicate = () => duplicateRequest([row], 'Grade Slip', 'my record');
    for (row.status of ['Pending','Processing','approved','Ready for Pickup']) assert.equal(duplicate(), row);
    assert.equal(duplicateRequest([row], 'Grade Slip', 'Employment'), undefined);
    assert.equal(duplicateRequest([row], 'Certificate of Enrollment', 'my record'), undefined);
    for (row.status of ['Cancelled','Completed']) assert.equal(duplicate(), undefined);
});
