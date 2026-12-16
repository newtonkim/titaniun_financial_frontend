import assert from 'node:assert/strict'
import { test } from 'node:test'
import { restructureSchedule } from './restructureSchedule.ts'

const row = (period, due_date, [principal, principal_paid], [interest, interest_paid], [fees, fees_paid], rolled = {}) => ({
  period, due_date, principal, principal_paid, interest, interest_paid, fees, fees_paid, ...rolled,
})
const view = (schedule) => schedule.map((item) => [item.period, item.due_date, item.principal, item.interest, item.fees, item.paid, item.still_owed, item.rolled_to])

test('the whole outstanding balance rolls into the new instalment as its principal', () => {
  // 2,000,000 at 10% a month: 97,500 paid of the 200,000 interest, the 3,500 fees unpaid.
  const statement = {
    loan: { principal: '2000000.00' },
    owed: { principal: '2000000.00', principal_interest: '200000.00', balance: '2106000.00', balance_interest: '210600.00' },
    schedule: [row(1, '2026-12-03', ['2000000.00', '0.00'], ['200000.00', '97500.00'], ['3500.00', '0.00'])],
  }

  assert.deepEqual(view(restructureSchedule(statement, 0, '2026-12-16')), [
    [1, '2026-12-03', 2000000, 200000, 3500, 97500, 2106000, 2],
    [2, '2027-01-03', 2106000, 210600, 0, 0, 2316600, null],
  ])
})

test('still owed runs on from what was lent, so each instalment shows how it came about', () => {
  const statement = {
    loan: { principal: '2000000.00' },
    owed: { principal: '1650000.00', principal_interest: '165000.00', balance: '1823300.00', balance_interest: '182330.00' },
    schedule: [
      row(1, '2026-11-30', ['350000.00', '350000.00'], ['200000.00', '200000.00'], ['2000.00', '2000.00']),
      row(2, '2026-12-30', ['1650000.00', '0.00'], ['165000.00', '0.00'], ['8300.00', '0.00']),
    ],
  }

  assert.deepEqual(view(restructureSchedule(statement, '5000', '2027-01-10')), [
    [1, '2026-11-30', 350000, 200000, 2000, 552000, 1650000, null],
    [2, '2026-12-30', 1650000, 165000, 8300, 0, 1823300, 3],
    [3, '2027-01-30', 1823300, 182330, 5000, 0, 2010630, null],
  ])
})

test('an instalment an earlier restructure rolled on shows what it was and where it went', () => {
  const statement = {
    loan: { principal: '2000000.00' },
    owed: { principal: '2106000.00', principal_interest: '210600.00', balance: '2316600.00', balance_interest: '231660.00' },
    schedule: [
      row(1, '2026-12-03', ['0.00', '0.00'], ['97500.00', '97500.00'], ['0.00', '0.00'], { rolled_principal: '2000000.00', rolled_interest: '102500.00', rolled_fees: '3500.00', rolled_into_period: 2 }),
      row(2, '2027-01-03', ['2106000.00', '0.00'], ['210600.00', '0.00'], ['0.00', '0.00']),
    ],
  }

  assert.deepEqual(view(restructureSchedule(statement, 0, '2027-01-20')).slice(0, 2), [
    [1, '2026-12-03', 2000000, 200000, 3500, 97500, 2106000, 2],
    [2, '2027-01-03', 2106000, 210600, 0, 0, 2316600, 3],
  ])
})
