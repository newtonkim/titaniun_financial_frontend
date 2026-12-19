import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addMonths, firstRepaymentLimit, firstRepaymentProblem, lastInstalmentDate } from './firstRepayment.ts'

test('months are added without spilling into the next month', () => {
  assert.equal(addMonths('2026-12-31', 2), '2027-02-28')
  assert.equal(addMonths('2026-12-12', 1), '2027-01-12')
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28')
})

test('the first repayment must fall within two months of the agreement, plus grace days', () => {
  assert.equal(firstRepaymentLimit('2026-12-31'), '2027-02-28')
  assert.equal(firstRepaymentLimit('2026-12-31', 10), '2027-03-10')

  assert.equal(firstRepaymentProblem('2026-12-12', '2027-01-12'), null)
  assert.equal(firstRepaymentProblem('2026-10-24', '2026-11-30'), null)
  assert.equal(firstRepaymentProblem('2026-12-31', '2027-02-27'), null)
  assert.match(firstRepaymentProblem('2026-12-31', '2027-02-28'), /first monthly instalment, not the last/)
  assert.equal(firstRepaymentProblem('2026-12-31', '2027-03-09', 10), null)
  assert.match(firstRepaymentProblem('2026-12-31', '2026-12-31'), /after the agreement/)
})

test('a seven-month loan starting 12 Jan ends 12 Jul', () => {
  // Entering the payoff date as the first repayment is what pushed schedules months late.
  assert.equal(lastInstalmentDate('2027-01-12', 7), '2027-07-12')
  assert.equal(lastInstalmentDate('2027-01-12', 1), '2027-01-12')
})
