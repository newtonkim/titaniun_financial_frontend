import { http } from '@/core/api/http'
import type { ISODate, Money, Wrapped } from '@/core/api/types'
import type { Letterhead } from '@/core/printing/letterhead'

/** What a loan still owes, laid out like its repayment invoice, and the write-off once recorded. Restructuring shows it too. */
export interface LoanWriteOffStatement {
  loan: {
    id: number
    loan_number: string
    status: string
    principal: Money
    interest_rate: Money
    interest_period: string | null
    disbursed_at: ISODate | null
    maturity_date: ISODate | null
    borrower: string | null
    member_number: string | null
    phone: string | null
  }
  /**
   * Still owed, before the fees entered by hand. `principal_interest` is one period's interest on the principal
   * still owed; `fees` the unpaid scheduled fees and charges. Only the principal is carried on the books.
   */
  owed: { principal: Money; interest: Money; principal_interest: Money; fees: Money; penalties: Money; total: Money }
  write_off: {
    id: number
    written_off_on: ISODate
    /** Fees and charges outstanding on the principal, entered by staff. */
    principal_fees: Money
    processing_fee: Money
    total: Money
    reason: string
    journal_entry_id: number | null
    written_off_by: string | null
  } | null
  schedule: { period: number; due_date: ISODate; principal: Money; interest: Money; fees: Money; total: Money; remaining: Money }[]
  letterhead: Letterhead
}

export const loanWriteOffsApi = {
  show: (loanId: number) => http.get<Wrapped<LoanWriteOffStatement>>(`/loans/${loanId}/write-off`).then((response) => response.data),
}

export interface LoanRestructurePayload {
  principal_fees: string
  restructured_on: string
  reason: string
}

/** A restructure as recorded: the instalment the principal still owed moved into. */
export interface LoanRestructure {
  id: number
  loan_id: number
  restructured_on: ISODate
  principal: Money
  principal_interest: Money
  principal_fees: Money
  total: Money
  due_date: ISODate | null
  reason: string
}

export const loanRestructuresApi = {
  store: (loanId: number, payload: LoanRestructurePayload) => http.post<Wrapped<LoanRestructure>>(`/loans/${loanId}/restructure`, payload).then((response) => response.data),
}

export type WriteOffScheduleRow = { period: number; due_date: ISODate; principal: Money | number; interest: Money | number; fees: Money | number; total: Money | number; remaining: Money | number }

/** The same day one month later, kept within the month: 30 Nov gives 30 Dec, 31 Jan gives 28 or 29 Feb. */
function nextMonth(date: ISODate): ISODate {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const day = Number(date.slice(8, 10))
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

/**
 * The repayment schedule as a restructure shows it: the loan's instalments, then one more carrying
 * what is still owed, due a month after the last instalment. It holds the principal outstanding,
 * the interest on that principal and the fees and charges on the principal entered by hand.
 */
export function writeOffSchedule(statement: LoanWriteOffStatement, principalFees: Money | number, writtenOffOn: ISODate): WriteOffScheduleRow[] {
  const rows: WriteOffScheduleRow[] = [...statement.schedule]
  const last = rows.at(-1)
  const principal = Number(statement.owed.principal)
  const interest = Number(statement.owed.principal_interest)
  const fees = Math.max(Number(principalFees) || 0, 0)
  const total = principal + interest + fees
  rows.push({ period: (last?.period ?? 0) + 1, due_date: nextMonth(last?.due_date ?? writtenOffOn), principal, interest, fees, total, remaining: total })
  return rows
}
