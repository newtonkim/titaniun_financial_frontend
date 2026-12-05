import { http } from '@/core/api/http'
import type { ISODate, Money, Wrapped } from '@/core/api/types'
import { escapeHtml as escape, letterheadHtml, openPrintWindow, type Letterhead } from '@/core/printing/letterhead'
import { formatDate, formatMoney } from '@/core/utils/format'
import { rateLabel, SCHEDULE_STYLES } from './invoices'

/** What a loan still owes, laid out like its repayment invoice, and the write-off once recorded. */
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

export interface LoanWriteOffPayload {
  principal_fees: string
  written_off_on: string
  reason: string
}

export const loanWriteOffsApi = {
  show: (loanId: number) => http.get<Wrapped<LoanWriteOffStatement>>(`/loans/${loanId}/write-off`).then((response) => response.data),
  store: (loanId: number, payload: LoanWriteOffPayload) => http.post<Wrapped<LoanWriteOffStatement>>(`/loans/${loanId}/write-off`, payload).then((response) => response.data),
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
 * The repayment schedule as the write-off shows it: the loan's instalments, then one more carrying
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

/** Print a recorded write-off on the letterhead, laid out like the repayment invoice. */
export function printLoanWriteOff(statement: LoanWriteOffStatement): void {
  const writeOff = statement.write_off
  if (!writeOff) return
  const { loan, owed, letterhead } = statement
  const row = (label: string, value: string) => `<tr><td>${escape(label)}</td><td class="num">${value}</td></tr>`
  const money = (value: Money | number) => escape(formatMoney(value))
  const schedule = writeOffSchedule(statement, writeOff.principal_fees, writeOff.written_off_on).map((item) => `<tr><td>${item.period}</td><td>${escape(formatDate(item.due_date))}</td><td class="num">${money(item.principal)}</td><td class="num">${money(item.interest)}</td><td class="num">${money(item.fees)}</td><td class="num">${money(item.total)}</td><td class="num">${Number(item.remaining) ? money(item.remaining) : '<span class="paid">Paid</span>'}</td></tr>`).join('')
  const body = `${letterheadHtml(letterhead)}
    <h2>LOAN WRITE-OFF</h2>
    <table class="meta"><tr><td>Loan Account No.: <b>${escape(loan.loan_number)}</b></td><td>Date: <b>${escape(formatDate(writeOff.written_off_on))}</b></td></tr>
      <tr><td>Borrower's name: <b>${escape(loan.borrower)}</b> ${loan.member_number ? `(${escape(loan.member_number)})` : ''}</td><td>Contact: ${escape(loan.phone)}</td></tr></table>
    <h2>Loan details</h2>
    <table>${row('Principal loan amount (UGX)', money(loan.principal))}${row('Interest rate', escape(rateLabel(loan.interest_rate, loan.interest_period)))}
      ${row('Principal outstanding (UGX)', money(owed.principal))}${row('Interest outstanding (UGX)', money(owed.interest))}
      ${row('Interest on outstanding principal (UGX)', money(owed.principal_interest))}${row('Fees and charges outstanding (UGX)', money(owed.fees))}${row('Fee & Charges outstanding on principal (UGX)', money(writeOff.principal_fees))}${Number(owed.penalties) ? row('Penalties outstanding (UGX)', money(owed.penalties)) : ''}
      ${Number(writeOff.processing_fee) ? row('Loan processing fee (UGX)', money(writeOff.processing_fee)) : ''}
      ${row('Total written off (UGX)', `<b>${money(writeOff.total)}</b>`)}${row('Maturity date', `<b>${escape(formatDate(loan.maturity_date))}</b>`)}</table>
    <h2>Repayment schedule</h2><table><thead><tr><th>No.</th><th>Due date</th><th class="num">Principal</th><th class="num">Interest</th><th class="num">Fees</th><th class="num">Instalment</th><th class="num">Still owed</th></tr></thead><tbody>${schedule}</tbody></table>
    <h2>Reason for write-off</h2><p style="white-space: pre-line">${escape(writeOff.reason)}</p>
    <p style="margin-top: 26px">Authorised by: <b>${escape(letterhead.authorised_signatory ?? writeOff.written_off_by ?? '')}</b> &nbsp; Signature ............................</p>`
  openPrintWindow(`Write-off ${loan.loan_number}`, `@page { size: A4; margin: 14mm; } ${SCHEDULE_STYLES} .meta td { border: 1px solid #94a3b8; }`, body)
}
