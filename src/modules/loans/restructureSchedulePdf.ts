import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import type { ISODate } from '@/core/api/types'
import { formatDate, formatMoney } from '@/core/utils/format'
import type { RestructureScheduleRow } from './restructureSchedule'
import type { LoanWriteOffStatement } from './writeOffs'

type Rgb = [number, number, number]

const NAVY: Rgb = [31, 42, 92]
const SLATE: Rgb = [100, 116, 139]
const INK: Rgb = [34, 44, 56]
const BORDER: Rgb = [222, 226, 232]

/**
 * Download the repayment schedule a restructure shows, as an A4 PDF under the letterhead: the loan and
 * borrower, then each instalment with what the member paid on it and what the loan still owed after it.
 */
export function downloadRestructureSchedule(statement: LoanWriteOffStatement, schedule: RestructureScheduleRow[], restructuredOn: ISODate): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const width = doc.internal.pageSize.getWidth()
  const margin = 14
  const right = width - margin
  const { letterhead, loan } = statement

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(15)
  doc.setTextColor(...NAVY)
  doc.text(letterhead.name, margin, 18)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  doc.setTextColor(...SLATE)
  if (letterhead.tagline) doc.text(letterhead.tagline, margin, 23)
  const contacts = [letterhead.address, letterhead.phone ? `Tel: ${letterhead.phone}` : null, letterhead.email ? `Email: ${letterhead.email}` : null].filter((line): line is string => !!line)
  contacts.forEach((line, index) => doc.text(line, right, 14 + index * 4.5, { align: 'right' }))
  doc.setDrawColor(...NAVY)
  doc.setLineWidth(0.8)
  doc.line(margin, 28, right, 28)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.setTextColor(...NAVY)
  doc.text('Repayment schedule', margin, 37)

  doc.setFontSize(9)
  doc.setTextColor(...INK)
  const borrower = `${loan.borrower ?? '—'}${loan.member_number ? ` (${loan.member_number})` : ''}`
  const details: [string, string][] = [
    ['Loan Account No.', loan.loan_number],
    ['Borrower', borrower],
    ['Contact', loan.phone ?? '—'],
    ['Restructure date', formatDate(restructuredOn)],
  ]
  details.forEach(([label, value], index) => {
    const y = 44 + index * 5
    doc.setFont('helvetica', 'normal')
    doc.text(`${label}:`, margin, y)
    doc.setFont('helvetica', 'bold')
    doc.text(value, margin + 32, y)
  })

  autoTable(doc, {
    startY: 66,
    head: [['No.', 'Due date', 'Principal', 'Interest', 'Fees', 'Amount paid', 'Still owed']],
    body: schedule.map((row) => [
      String(row.period),
      formatDate(row.due_date),
      formatMoney(row.principal),
      formatMoney(row.interest),
      formatMoney(row.fees),
      formatMoney(row.paid),
      formatMoney(row.still_owed),
    ]),
    margin: { left: margin, right: margin, bottom: 18 },
    theme: 'grid',
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8.5 },
    columnStyles: { 0: { halign: 'center', cellWidth: 11 }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.6, textColor: INK, lineColor: BORDER, lineWidth: 0.2 },
  })

  doc.save(`${loan.loan_number}-restructure-schedule.pdf`)
}
