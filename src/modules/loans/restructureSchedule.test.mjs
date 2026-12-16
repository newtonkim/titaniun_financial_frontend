import assert from 'node:assert/strict'
import { test } from 'node:test'
import { restructureSchedule } from './restructureSchedule.ts'

const row = (period, due_date, principal, principal_paid, interest, fees, remaining) => ({
  period, due_date, principal, principal_paid, interest, fees, total: String(Number(principal) + Number(interest) + Number(fees)), remaining,
})

test('the unpaid principal moves off the old instalments into one new instalment, not onto both', () => {
  const statement = {
    owed: { principal: '1650000.00', principal_interest: '165000.00' },
    schedule: [
      row(1, '2026-11-30', '350000.00', '350000.00', '200000.00', '2000.00', '0.00'),
      row(2, '2026-12-30', '1650000.00', '0.00', '165000.00', '8300.00', '1823300.00'),
    ],
  }

  const schedule = restructureSchedule(statement, 0, '2026-12-09')

  assert.equal(schedule.length, 3)
  assert.deepEqual(schedule.map((item) => [item.period, item.due_date, Number(item.principal), Number(item.remaining)]), [
    [1, '2026-11-30', 350000, 0],
    [2, '2026-12-30', 0, 173300],
    [3, '2027-01-30', 1650000, 1815000],
  ])
  // Instalment 2's principal is still shown, marked as moved to the new instalment 3.
  assert.deepEqual([schedule[1].moved, schedule[1].moved_to, schedule[0].moved], [1650000, 3, 0])
  // The loan's 2,000,000 principal is counted once across the schedule.
  assert.equal(schedule.reduce((sum, item) => sum + Number(item.principal), 0), 2000000)
})

test('a partly paid instalment keeps the principal already paid', () => {
  const statement = {
    owed: { principal: '600000.00', principal_interest: '60000.00' },
    schedule: [row(1, '2027-01-31', '1000000.00', '400000.00', '100000.00', '0.00', '600000.00')],
  }

  const schedule = restructureSchedule(statement, '5000', '2027-02-10')

  assert.deepEqual(schedule.map((item) => [item.due_date, Number(item.principal), Number(item.total), Number(item.remaining)]), [
    ['2027-01-31', 400000, 500000, 0],
    ['2027-02-28', 600000, 665000, 665000],
  ])
})

test('the new instalment charges interest on the whole outstanding balance', () => {
  const statement = {
    owed: { principal: '2000000.00', principal_interest: '200000.00', balance: '2106000.00', balance_interest: '210600.00' },
    schedule: [row(1, '2026-12-03', '2000000.00', '0.00', '200000.00', '3500.00', '2106000.00')],
  }

  const schedule = restructureSchedule(statement, 0, '2026-12-16')

  assert.deepEqual(schedule.map((item) => [item.due_date, Number(item.principal), Number(item.interest), Number(item.remaining)]), [
    ['2026-12-03', 0, 200000, 106000],
    ['2027-01-03', 2000000, 210600, 2210600],
  ])
})
