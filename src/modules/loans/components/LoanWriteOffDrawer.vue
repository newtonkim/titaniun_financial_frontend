<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Printer } from 'lucide-vue-next'
import { ApiError } from '@/core/api/http'
import AppDrawer from '@/core/components/AppDrawer.vue'
import { Button } from '@/core/components/ui/button'
import { formatDate, formatMoney } from '@/core/utils/format'
import { rateLabel } from '../invoices'
import { loanWriteOffsApi, printLoanWriteOff, writeOffSchedule, type LoanWriteOffStatement } from '../writeOffs'

/**
 * Write off a disbursed loan: the statement of what is still owed, laid out like the repayment
 * invoice, with the loan processing fee entered by hand. Once recorded it can be printed.
 */
const props = defineProps<{ loanId: number | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ writtenOff: [] }>()

const today = () => new Date().toLocaleDateString('en-CA')
const statement = ref<LoanWriteOffStatement | null>(null)
const loading = ref(false)
const saving = ref(false)
const message = ref('')
const errors = ref<Record<string, string[]>>({})
const confirmed = ref(false)
const form = reactive({ principal_fees: '', processing_fee: '', written_off_on: today(), reason: '' })

const recorded = computed(() => statement.value?.write_off ?? null)
const fee = computed(() => (recorded.value ? Number(recorded.value.processing_fee) : Math.max(Number(form.processing_fee) || 0, 0)))
const schedule = computed(() => (statement.value ? writeOffSchedule(statement.value, fee.value) : []))
const principalFees = computed(() => Math.max(Number(form.principal_fees) || 0, 0))
const total = computed(() => (recorded.value ? Number(recorded.value.total) : Number(statement.value?.owed.total ?? 0) + principalFees.value + fee.value))

watch(open, async (isOpen) => {
  if (!isOpen || props.loanId === null) return
  statement.value = null
  message.value = ''
  errors.value = {}
  confirmed.value = false
  Object.assign(form, { principal_fees: '', processing_fee: '', written_off_on: today(), reason: '' })
  loading.value = true
  try {
    statement.value = await loanWriteOffsApi.show(props.loanId)
  } catch (failure) {
    message.value = failure instanceof Error ? failure.message : 'Could not load the loan.'
  } finally {
    loading.value = false
  }
})

async function writeOff(): Promise<void> {
  if (props.loanId === null || recorded.value) return
  saving.value = true
  message.value = ''
  errors.value = {}
  try {
    statement.value = await loanWriteOffsApi.store(props.loanId, { ...form, principal_fees: form.principal_fees || '0', processing_fee: form.processing_fee || '0', reason: form.reason.trim() })
    emit('writtenOff')
  } catch (failure) {
    message.value = failure instanceof Error ? failure.message : 'Could not write off the loan.'
    errors.value = failure instanceof ApiError ? failure.errors : {}
  } finally {
    saving.value = false
  }
}

const field = 'w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-sm text-foreground'
</script>

<template>
  <AppDrawer
    v-model:open="open"
    title="Write off loan"
    description="Record a loan that will not be repaid. The principal still owed is moved to Loan Write-off Expense."
    width="w-full sm:max-w-[860px]"
    :loading="saving"
    :save-disabled="loading || !statement || !confirmed"
    save-button-text="Write off"
    save-loading-text="Writing off..."
    @save="writeOff"
  >
    <p v-if="message" role="alert" class="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ message }}</p>
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">Loading the loan…</p>

    <div v-if="statement" class="write-off flex flex-col gap-5 text-sm">
      <header class="flex justify-between gap-6 border-b-[3px] border-navy pb-3 dark:border-white">
        <div>
          <p class="text-lg font-bold text-navy dark:text-white">{{ statement.letterhead.name }}</p>
          <p v-if="statement.letterhead.tagline" class="text-xs text-brand italic">“{{ statement.letterhead.tagline }}”</p>
        </div>
        <div class="text-right text-xs leading-relaxed text-muted-foreground">
          <p v-if="statement.letterhead.address">{{ statement.letterhead.address }}</p>
          <p v-if="statement.letterhead.phone">Tel: {{ statement.letterhead.phone }}</p>
          <p v-if="statement.letterhead.email">Email: {{ statement.letterhead.email }}</p>
        </div>
      </header>

      <section>
        <h3>Loan write-off</h3>
        <table class="meta">
          <tbody>
            <tr>
              <td>Loan Account No.: <b>{{ statement.loan.loan_number }}</b></td>
              <td>Date: <b>{{ formatDate(recorded?.written_off_on ?? form.written_off_on) }}</b></td>
            </tr>
            <tr>
              <td>Borrower's name: <b>{{ statement.loan.borrower }}</b> <span v-if="statement.loan.member_number">({{ statement.loan.member_number }})</span></td>
              <td>Contact: {{ statement.loan.phone ?? '—' }}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3>Loan details</h3>
        <table>
          <tbody>
            <tr><td>Principal loan amount (UGX)</td><td class="num">{{ formatMoney(statement.loan.principal) }}</td></tr>
            <tr><td>Interest rate</td><td class="num">{{ rateLabel(statement.loan.interest_rate, statement.loan.interest_period) }}</td></tr>
            <tr><td>Principal outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.principal) }}</td></tr>
            <tr><td>Interest outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.interest) }}</td></tr>
            <tr><td>Interest on outstanding principal (UGX)</td><td class="num">{{ formatMoney(statement.owed.principal_interest) }}</td></tr>
            <tr><td>Fees and charges outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.fees) }}</td></tr>
            <tr>
              <td><label for="write-off-principal-fees">Fee &amp; Charges outstanding on principal (UGX)</label></td>
              <td class="num">
                <template v-if="recorded">{{ formatMoney(recorded.principal_fees) }}</template>
                <template v-else>
                  <input id="write-off-principal-fees" v-model="form.principal_fees" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" :class="[field, 'max-w-48 text-right tabular-nums']" :aria-invalid="!!errors.principal_fees" />
                  <span v-if="errors.principal_fees" class="mt-1 block text-xs text-destructive">{{ errors.principal_fees[0] }}</span>
                </template>
              </td>
            </tr>
            <tr v-if="Number(statement.owed.penalties)"><td>Penalties outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.penalties) }}</td></tr>
            <tr>
              <td><label for="write-off-fee">Loan processing fee (UGX)</label></td>
              <td class="num">
                <template v-if="recorded">{{ formatMoney(recorded.processing_fee) }}</template>
                <template v-else>
                  <input id="write-off-fee" v-model="form.processing_fee" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" :class="[field, 'max-w-48 text-right tabular-nums']" :aria-invalid="!!errors.processing_fee" />
                  <span v-if="errors.processing_fee" class="mt-1 block text-xs text-destructive">{{ errors.processing_fee[0] }}</span>
                </template>
              </td>
            </tr>
            <tr><td>Total written off (UGX)</td><td class="num"><b>{{ formatMoney(total) }}</b></td></tr>
            <tr><td>Maturity date</td><td class="num"><b>{{ formatDate(statement.loan.maturity_date) }}</b></td></tr>
          </tbody>
        </table>
      </section>

      <section>
        <h3>Repayment schedule</h3>
        <div class="overflow-x-auto">
          <table class="schedule">
            <thead>
              <tr><th>No.</th><th>Due date</th><th class="num">Principal</th><th class="num">Interest</th><th class="num">Loan processing fee</th><th class="num">Instalment</th><th class="num">Still owed</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in schedule" :key="item.period">
                <td>{{ item.period }}</td>
                <td>{{ formatDate(item.due_date) }}</td>
                <td class="num">{{ formatMoney(item.principal) }}</td>
                <td class="num">{{ formatMoney(item.interest) }}</td>
                <td class="num">{{ formatMoney(item.fees) }}</td>
                <td class="num">{{ formatMoney(item.total) }}</td>
                <td class="num">
                  <template v-if="Number(item.remaining)">{{ formatMoney(item.remaining) }}</template>
                  <span v-else class="font-semibold text-emerald-700">Paid</span>
                </td>
              </tr>
              <tr v-if="!schedule.length"><td colspan="7" class="text-muted-foreground">This loan has no repayment schedule.</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section v-if="recorded" class="flex flex-col gap-3">
        <h3>Reason for write-off</h3>
        <p class="whitespace-pre-line">{{ recorded.reason }}</p>
        <p>Written off by <b>{{ recorded.written_off_by ?? '—' }}</b> on {{ formatDate(recorded.written_off_on) }}.</p>
        <p class="rounded-md bg-emerald-50 px-3 py-2 text-emerald-800 dark:bg-emerald-900/20 dark:text-emerald-300" role="status">
          The loan is written off.<template v-if="recorded.journal_entry_id"> The principal was moved to Loan Write-off Expense.</template>
        </p>
      </section>

      <section v-else class="flex flex-col gap-3">
        <h3>Write-off</h3>
        <label class="flex flex-col gap-1 font-medium" for="write-off-date">
          Write-off date
          <input id="write-off-date" v-model="form.written_off_on" type="date" :max="today()" :class="[field, 'max-w-48']" :aria-invalid="!!errors.written_off_on" />
          <span v-if="errors.written_off_on" class="text-xs font-normal text-destructive">{{ errors.written_off_on[0] }}</span>
        </label>
        <label class="flex flex-col gap-1 font-medium" for="write-off-reason">
          Reason <span class="sr-only">(required)</span>
          <textarea id="write-off-reason" v-model="form.reason" rows="3" maxlength="1000" required placeholder="Why the loan cannot be recovered" :class="field" :aria-invalid="!!errors.reason" />
          <span v-if="errors.reason" class="text-xs font-normal text-destructive">{{ errors.reason[0] }}</span>
        </label>
        <label class="flex items-start gap-2">
          <input v-model="confirmed" type="checkbox" class="mt-0.5 h-4 w-4 accent-brand" />
          <span>I understand that writing off closes this loan for good and cannot be undone here.</span>
        </label>
      </section>
    </div>

    <template v-if="recorded" #actions>
      <div class="flex w-full items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" @click="open = false">Close</Button>
        <Button type="button" size="sm" @click="statement && printLoanWriteOff(statement)"><Printer /> Print</Button>
      </div>
    </template>
  </AppDrawer>
</template>

<style scoped>
.write-off h3 { margin-bottom: 6px; font-size: 13px; font-weight: 700; color: var(--color-navy, #1f2a5c); }
.write-off table { width: 100%; border-collapse: collapse; }
.write-off td, .write-off th { border: 1px solid var(--color-border, #e2e8f0); padding: 6px 8px; vertical-align: middle; }
.write-off .meta td { border-color: #94a3b8; }
.write-off th { background: #f8fafc; color: #64748b; font-size: 10px; font-weight: 600; text-align: left; text-transform: uppercase; letter-spacing: .04em; }
.write-off .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
:global(.dark) .write-off h3 { color: #fff; }
:global(.dark) .write-off th { background: transparent; }
</style>
