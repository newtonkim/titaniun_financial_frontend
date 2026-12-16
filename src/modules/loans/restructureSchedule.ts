import type { ISODate, Money } from '@/core/api/types'
import type { LoanWriteOffStatement } from './writeOffs'

/** `moved` is principal moved off the instalment to instalment `moved_to`; it is shown, not owed again. */
export type WriteOffScheduleRow = { period: number; due_date: ISODate; principal: Money | number; interest: Money | number; fees: Money | number; total: Money | number; remaining: Money | number; moved?: number; moved_to?: number | null }

/** The same day one month later, kept within the month: 30 Nov gives 30 Dec, 31 Jan gives 28 or 29 Feb. */
function nextMonth(date: ISODate): ISODate {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

/**
 * The repayment schedule as a restructure shows it: the loan's instalments with their unpaid principal
 * taken off, as the restructure does, then one more carrying what is still owed, due a month after the
 * last instalment. It holds the principal outstanding, one period's interest on the outstanding balance and
 * the fees and charges on the principal entered by hand. Unpaid interest and fees stay where they were.
 */
export function restructureSchedule(statement: LoanWriteOffStatement, principalFees: Money | number, writtenOffOn: ISODate): WriteOffScheduleRow[] {
  const period = (statement.schedule.at(-1)?.period ?? 0) + 1
  const rows: WriteOffScheduleRow[] = statement.schedule.map((row) => {
    const moved = Number(row.principal) - Number(row.principal_paid)
    const earlier = Number(row.moved_principal ?? 0)
    return {
      ...row,
      principal: Number(row.principal_paid),
      total: Number(row.total) - moved,
      remaining: Number(row.remaining) - moved,
      moved: moved + earlier,
      moved_to: moved > 0 ? period : (row.moved_to_period ?? null),
    }
  })
  const last = rows.at(-1)
  const principal = Number(statement.owed.principal)
  const interest = Number(statement.owed.balance_interest ?? statement.owed.principal_interest)
  const fees = Math.max(Number(principalFees) || 0, 0)
  const total = principal + interest + fees
  rows.push({ period, due_date: nextMonth(last?.due_date ?? writtenOffOn), principal, interest, fees, total, remaining: total })
  return rows
}
