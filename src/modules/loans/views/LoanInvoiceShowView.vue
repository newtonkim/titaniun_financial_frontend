<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Printer } from 'lucide-vue-next'
import PageHeader from '@/core/components/PageHeader.vue'
import { Button } from '@/core/components/ui/button'
import { formatDate, formatEnum, formatMoney } from '@/core/utils/format'
import { INVOICE_STATUS, invoiceNumber, loanInvoicesApi, printLoadedLoanInvoice, rateLabel, type LoanInvoice } from '../invoices'

/** One loan invoice: what it asks the borrower to pay, by when, and the schedule it sits in. */
const props = defineProps<{ id: string }>()

const invoice = ref<LoanInvoice | null>(null)
const loadError = ref('')

async function load() {
  loadError.value = ''
  try {
    invoice.value = await loanInvoicesApi.show(Number(props.id))
  } catch {
    loadError.value = 'This invoice could not be loaded.'
  }
}

watch(() => props.id, load, { immediate: true })

const status = computed(() => (invoice.value ? INVOICE_STATUS[invoice.value.status] : null))
const money = (value: string | number) => `UGX ${formatMoney(value)}`
const card = 'rounded-lg border border-border bg-background'
const term = 'text-xs font-semibold text-muted-foreground'
</script>

<template>
  <div class="tw-scope flex flex-col gap-6">
    <p v-if="loadError" role="alert" class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ loadError }}</p>

    <template v-if="invoice && status">
      <PageHeader :title="`Invoice ${invoiceNumber(invoice.number)}`" :description="invoice.loan.borrower ?? undefined">
        <Button as-child variant="outline" size="sm"><RouterLink :to="{ name: 'loans.invoices' }">All invoices</RouterLink></Button>
        <Button as-child variant="outline" size="sm"><RouterLink :to="{ name: 'loans.show', params: { id: invoice.loan.id } }">View loan</RouterLink></Button>
        <Button size="sm" :disabled="!invoice.letterhead" @click="printLoadedLoanInvoice(invoice)"><Printer /> Print</Button>
      </PageHeader>

      <div class="grid gap-6 xl:grid-cols-3">
        <section :class="[card, 'min-w-0 self-start xl:col-span-2']">
          <h2 class="border-b border-border px-5 py-3 text-section text-heading">Amount due</h2>
          <dl class="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt :class="term">Status</dt><dd class="mt-1"><span class="badge" :class="`badge--${status.badge}`">{{ status.label }}</span></dd></div>
            <div><dt :class="term">Total due</dt><dd class="mt-1 text-sm font-semibold tabular-nums">{{ money(invoice.total_due) }}</dd></div>
            <div><dt :class="term">Due date</dt><dd class="mt-1 text-sm font-semibold">{{ formatDate(invoice.due_on) }}</dd></div>
            <div><dt :class="term">Principal due</dt><dd class="mt-1 text-sm tabular-nums">{{ money(invoice.principal_due) }}</dd></div>
            <div><dt :class="term">Interest due</dt><dd class="mt-1 text-sm tabular-nums">{{ money(invoice.interest_due) }}</dd></div>
            <div v-if="Number(invoice.fees_due)"><dt :class="term">Fees and charges due</dt><dd class="mt-1 text-sm tabular-nums">{{ money(invoice.fees_due) }}</dd></div>
            <div v-if="Number(invoice.arrears)"><dt :class="term">Of which arrears</dt><dd class="mt-1 text-sm tabular-nums">{{ money(invoice.arrears) }}</dd></div>
            <div><dt :class="term">Issued</dt><dd class="mt-1 text-sm">{{ formatDate(invoice.issued_on) }}</dd></div>
            <div><dt :class="term">Kind</dt><dd class="mt-1 text-sm">{{ formatEnum(invoice.kind) }}</dd></div>
            <div v-if="invoice.issued_by"><dt :class="term">Issued by</dt><dd class="mt-1 text-sm">{{ invoice.issued_by }}</dd></div>
          </dl>
        </section>

        <section :class="[card, 'min-w-0 self-start']">
          <h2 class="border-b border-border px-5 py-3 text-section text-heading">Loan</h2>
          <dl class="grid gap-4 p-5">
            <div><dt :class="term">Loan number</dt><dd class="mt-1 text-sm"><RouterLink class="font-semibold text-navy underline-offset-2 hover:underline dark:text-white" :to="{ name: 'loans.show', params: { id: invoice.loan.id } }">{{ invoice.loan.loan_number }}</RouterLink></dd></div>
            <div><dt :class="term">Borrower</dt><dd class="mt-1 text-sm">{{ invoice.loan.borrower ?? '—' }}<span v-if="invoice.loan.member_number" class="text-muted-foreground"> ({{ invoice.loan.member_number }})</span></dd></div>
            <div v-if="invoice.loan.phone"><dt :class="term">Contact</dt><dd class="mt-1 text-sm">{{ invoice.loan.phone }}</dd></div>
            <div v-if="invoice.loan.product"><dt :class="term">Product</dt><dd class="mt-1 text-sm">{{ invoice.loan.product }}</dd></div>
            <div><dt :class="term">Principal</dt><dd class="mt-1 text-sm tabular-nums">{{ money(invoice.loan.principal) }}</dd></div>
            <div><dt :class="term">Interest rate</dt><dd class="mt-1 text-sm">{{ rateLabel(invoice.loan.interest_rate, invoice.loan.interest_period) }}</dd></div>
            <div v-if="invoice.loan.disbursed_at"><dt :class="term">Disbursed</dt><dd class="mt-1 text-sm">{{ formatDate(invoice.loan.disbursed_at) }}</dd></div>
            <div v-if="invoice.loan.maturity_date"><dt :class="term">Matures</dt><dd class="mt-1 text-sm">{{ formatDate(invoice.loan.maturity_date) }}</dd></div>
          </dl>
        </section>
      </div>

      <section v-if="invoice.schedule?.length" :class="card">
        <h2 class="border-b border-border px-5 py-3 text-section text-heading">Repayment schedule</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-sm">
            <thead class="text-left text-xs text-muted-foreground">
              <tr class="border-b border-border">
                <th class="px-5 py-2 font-semibold">No.</th>
                <th class="px-5 py-2 font-semibold">Due date</th>
                <th class="px-5 py-2 text-right font-semibold">Principal</th>
                <th class="px-5 py-2 text-right font-semibold">Interest</th>
                <th class="px-5 py-2 text-right font-semibold">Fees</th>
                <th class="px-5 py-2 text-right font-semibold">Instalment</th>
                <th class="px-5 py-2 text-right font-semibold">Still owed</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-border">
              <tr v-for="item in invoice.schedule" :key="item.period">
                <td class="px-5 py-2">{{ item.period }}</td>
                <td class="px-5 py-2">{{ formatDate(item.due_date) }}</td>
                <td class="px-5 py-2 text-right tabular-nums">{{ formatMoney(item.principal) }}</td>
                <td class="px-5 py-2 text-right tabular-nums">{{ formatMoney(item.interest) }}</td>
                <td class="px-5 py-2 text-right tabular-nums">{{ formatMoney(item.fees) }}</td>
                <td class="px-5 py-2 text-right tabular-nums">{{ formatMoney(item.total) }}</td>
                <td class="px-5 py-2 text-right tabular-nums">
                  <template v-if="Number(item.remaining)">{{ formatMoney(item.remaining) }}</template>
                  <span v-else-if="item.rolled_into_period" class="text-muted-foreground">Rolled into No. {{ item.rolled_into_period }}</span>
                  <span v-else class="font-semibold text-emerald-700 dark:text-emerald-400">Paid</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
</template>
