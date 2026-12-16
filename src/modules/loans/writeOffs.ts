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
    /** Penalties earlier restructures turned into principal; absent on a recorded write-off. */
    penalties_capitalised?: Money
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
   * `balance` is everything still owed (principal, interest, fees and penalties) and `balance_interest` one
   * period's interest on it, which a restructure charges; a recorded write-off has neither. `balance_class`
   * is the class the balance falls in, at whose quoted rate that interest runs, when it isn't the loan's own.
   */
  owed: {
    balance?: Money
    principal: Money
    interest: Money
    principal_interest: Money
    fees: Money
    penalties: Money
    balance_interest?: Money
    balance_class?: { id: number; name: string; interest_rate: Money; interest_period: string } | null
    total: Money
  }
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
  /** `rolled_*` is what an earlier restructure rolled off the instalment into instalment `rolled_into_period`. */
  schedule: {
    period: number
    due_date: ISODate
    principal: Money
    principal_paid: Money
    interest: Money
    interest_paid?: Money
    fees: Money
    fees_paid?: Money
    total: Money
    remaining: Money
    rolled_principal?: Money | null
    rolled_interest?: Money | null
    rolled_fees?: Money | null
    rolled_into_period?: number | null
  }[]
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
