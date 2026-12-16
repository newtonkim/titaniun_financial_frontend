import type { ISODate, Money } from '@/core/api/types'
import type { LoanWriteOffStatement } from './writeOffs'

/**
 * One instalment as a restructure shows it: what it was scheduled to collect, what the member paid on
 * it, and what the loan still owed after it. `rolled_to` is the instalment its unpaid part went to.
 */
export type RestructureScheduleRow = {
  period: number
  due_date: ISODate
  principal: number
  interest: number
  fees: number
  paid: number
  still_owed: number
  rolled_to: number | null
}

/** The same day one month later, kept within the month: 30 Nov gives 30 Dec, 31 Jan gives 28 or 29 Feb. */
function nextMonth(date: ISODate): ISODate {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

/**
 * The repayment schedule as a restructure shows it. Each instalment keeps the principal, interest and
 * fees it was scheduled to collect, with what the member paid on it and what the loan still owed after
 * it: what was lent, plus each instalment's interest and fees, less what was paid. Whatever is unpaid
 * rolls into one more instalment, due a month after the last one, whose principal is the outstanding
 * balance, with a month's interest on it and the fees on it entered by hand.
 */
export function restructureSchedule(statement: LoanWriteOffStatement, principalFees: Money | number, restructuredOn: ISODate): RestructureScheduleRow[] {
  const period = (statement.schedule.at(-1)?.period ?? 0) + 1
  let stillOwed = Number(statement.loan.principal) + Number(statement.loan.penalties_capitalised ?? 0)

  const rows: RestructureScheduleRow[] = statement.schedule.map((row) => {
    const paid = Number(row.principal_paid) + Number(row.interest_paid ?? 0) + Number(row.fees_paid ?? 0)
    const unpaid = Number(row.principal) + Number(row.interest) + Number(row.fees) - paid
    const interest = Number(row.interest) + Number(row.rolled_interest ?? 0)
    const fees = Number(row.fees) + Number(row.rolled_fees ?? 0)
    stillOwed += interest + fees - paid
    return {
      period: row.period,
      due_date: row.due_date,
      principal: Number(row.principal) + Number(row.rolled_principal ?? 0),
      interest,
      fees,
      paid,
      still_owed: stillOwed,
      rolled_to: unpaid > 0.005 ? period : (row.rolled_into_period ?? null),
    }
  })

  const balance = Number(statement.owed.balance ?? statement.owed.principal)
  const interest = Number(statement.owed.balance_interest ?? statement.owed.principal_interest)
  const fees = Math.max(Number(principalFees) || 0, 0)
  rows.push({
    period,
    due_date: nextMonth(statement.schedule.at(-1)?.due_date ?? restructuredOn),
    principal: balance,
    interest,
    fees,
    paid: 0,
    still_owed: balance + interest + fees,
    rolled_to: null,
  })

  return rows
}
