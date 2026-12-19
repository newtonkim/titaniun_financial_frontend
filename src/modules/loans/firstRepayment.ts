import type { ISODate } from '@/core/api/types'

/** The same day `months` later, kept within the month: 31 Dec plus two gives 28 Feb. */
export function addMonths(date: ISODate, months: number): ISODate {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7)) - 1 + months
  const day = Number(date.slice(8, 10))
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
}

function addDays(date: ISODate, days: number): ISODate {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)
  return at.toISOString().slice(0, 10)
}

/**
 * The first date a continuing-client agreement's first repayment can no longer fall on: two months after
 * the agreement date, plus the product's grace days. The backend applies the same rule.
 */
export function firstRepaymentLimit(agreementDate: ISODate, graceDays = 0): ISODate {
  return addDays(addMonths(agreementDate, 2), graceDays)
}

/**
 * Why a first repayment date doesn't fit, or null. Staff have entered the date the loan is paid off,
 * which pushes every instalment months late.
 */
export function firstRepaymentProblem(agreementDate: ISODate, firstRepaymentDate: ISODate, graceDays = 0): string | null {
  if (firstRepaymentDate <= agreementDate) return 'The first repayment must be after the agreement and cash disbursement date.'
  if (firstRepaymentDate >= firstRepaymentLimit(agreementDate, graceDays))
    return 'Enter the date of the first monthly instalment, not the last. It must fall within two months of the agreement date.'
  return null
}

/** When the last of `term` monthly instalments falls due. */
export function lastInstalmentDate(firstRepaymentDate: ISODate, term: number): ISODate {
  return addMonths(firstRepaymentDate, Math.max(term, 1) - 1)
}
