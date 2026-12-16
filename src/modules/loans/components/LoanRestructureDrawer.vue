<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { Download } from 'lucide-vue-next'
import { ApiError } from '@/core/api/http'
import AppDrawer from '@/core/components/AppDrawer.vue'
import { Button } from '@/core/components/ui/button'
import { formatDate, formatMoney } from '@/core/utils/format'
import { rateLabel } from '../invoices'
import { restructureSchedule } from '../restructureSchedule'
import { loanRestructuresApi, loanWriteOffsApi, type LoanWriteOffStatement } from '../writeOffs'

/**
 * Restructure a disbursed loan: the statement of what is still owed, laid out like the repayment
 * invoice, ending with the instalment the outstanding balance rolls into as its principal, with a
 * month's interest on it and the fees and charges outstanding on the principal entered by hand. The
 * unpaid interest and fees are capitalised. The loan keeps its number and stays open.
 */
const props = defineProps<{ loanId: number | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ restructured: [] }>()

const today = () => new Date().toLocaleDateString('en-CA')
const statement = ref<LoanWriteOffStatement | null>(null)
const loading = ref(false)
const saving = ref(false)
const message = ref('')
const downloading = ref(false)
const errors = ref<Record<string, string[]>>({})
const confirmed = ref(false)
const form = reactive({ principal_fees: '', restructured_on: today(), reason: '' })

const principalFees = computed(() => Math.max(Number(form.principal_fees) || 0, 0))
const schedule = computed(() => (statement.value ? restructureSchedule(statement.value, principalFees.value, form.restructured_on) : []))
const carried = computed(() => schedule.value.at(-1)?.still_owed ?? 0)
// A loan is restructured once its last instalment falls due, so months don't stack up before then.
const lastDue = computed(() => statement.value?.schedule.at(-1)?.due_date ?? null)
const notDueYet = computed(() => lastDue.value !== null && form.restructured_on < lastDue.value.slice(0, 10))

watch(open, async (isOpen) => {
  if (!isOpen || props.loanId === null) return
  statement.value = null
  message.value = ''
  errors.value = {}
  confirmed.value = false
  Object.assign(form, { principal_fees: '', restructured_on: today(), reason: '' })
  loading.value = true
  try {
    statement.value = await loanWriteOffsApi.show(props.loanId)
  } catch (failure) {
    message.value = failure instanceof Error ? failure.message : 'Could not load the loan.'
  } finally {
    loading.value = false
  }
})

/** The PDF library loads only when someone downloads the schedule. */
async function downloadSchedule(): Promise<void> {
  if (!statement.value) return
  downloading.value = true
  try {
    const { downloadRestructureSchedule } = await import('../restructureSchedulePdf')
    downloadRestructureSchedule(statement.value, schedule.value, form.restructured_on)
  } catch {
    message.value = 'Could not download the repayment schedule.'
  } finally {
    downloading.value = false
  }
}

async function restructure(): Promise<void> {
  if (props.loanId === null) return
  saving.value = true
  message.value = ''
  errors.value = {}
  try {
    await loanRestructuresApi.store(props.loanId, { ...form, principal_fees: form.principal_fees || '0', reason: form.reason.trim() })
    emit('restructured')
    open.value = false
  } catch (failure) {
    message.value = failure instanceof Error ? failure.message : 'Could not restructure the loan.'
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
    title="Restructure loan"
    description="Move the principal still owed into one more instalment, due a month after the last one. The loan keeps its number."
    width="w-full sm:max-w-[860px]"
    :loading="saving"
    :save-disabled="loading || !statement || !confirmed || notDueYet"
    save-button-text="Restructure"
    save-loading-text="Restructuring..."
    @save="restructure"
  >
    <p v-if="message" role="alert" class="mb-4 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ message }}</p>
    <p v-if="notDueYet && lastDue" role="status" class="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
      This loan can be restructured from {{ formatDate(lastDue) }}, when its last instalment falls due.
    </p>
    <p v-if="loading" role="status" class="text-sm text-muted-foreground">Loading the loan…</p>

    <div v-if="statement" class="restructure flex flex-col gap-5 text-sm">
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
        <h3>Loan restructure</h3>
        <table class="meta">
          <tbody>
            <tr>
              <td>Loan Account No.: <b>{{ statement.loan.loan_number }}</b></td>
              <td>Date: <b>{{ formatDate(form.restructured_on) }}</b></td>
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
            <tr><td>Outstanding balance (UGX)</td><td class="num"><b>{{ formatMoney(statement.owed.balance) }}</b></td></tr>
            <tr><td>Principal loan amount (UGX)</td><td class="num">{{ formatMoney(statement.loan.principal) }}</td></tr>
            <tr><td>Interest rate</td><td class="num">{{ rateLabel(statement.loan.interest_rate, statement.loan.interest_period) }}</td></tr>
            <tr v-if="statement.owed.balance_class">
              <td>Moves to class</td>
              <td class="num">
                <b>{{ statement.owed.balance_class.name }}</b> ·
                {{ Number(statement.owed.balance_class.interest_rate).toFixed(2) }}% {{ statement.owed.balance_class.interest_period === 'per_month' ? 'per month' : 'per year' }}
              </td>
            </tr>
            <tr><td>Principal outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.principal) }}</td></tr>
            <tr><td>Interest outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.interest) }}</td></tr>
            <tr><td>Fees and charges outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.fees) }}</td></tr>
            <tr v-if="Number(statement.owed.penalties)"><td>Penalties outstanding (UGX)</td><td class="num">{{ formatMoney(statement.owed.penalties) }}</td></tr>
            <tr><td>Interest on outstanding balances (UGX)</td><td class="num">{{ formatMoney(statement.owed.balance_interest) }}</td></tr>
            <tr>
              <td><label for="restructure-principal-fees">Fee &amp; Charges outstanding on principal (UGX)</label></td>
              <td class="num">
                <input id="restructure-principal-fees" v-model="form.principal_fees" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" :class="[field, 'max-w-48 text-right tabular-nums']" :aria-invalid="!!errors.principal_fees" />
                <span v-if="errors.principal_fees" class="mt-1 block text-xs text-destructive">{{ errors.principal_fees[0] }}</span>
              </td>
            </tr>
            <tr><td>Total carried forward (UGX)</td><td class="num"><b>{{ formatMoney(carried) }}</b></td></tr>
            <tr><td>New maturity date</td><td class="num"><b>{{ formatDate(schedule.at(-1)?.due_date ?? statement.loan.maturity_date) }}</b></td></tr>
          </tbody>
        </table>
      </section>

      <section>
        <div class="mb-1.5 flex items-center justify-between gap-3">
          <h3 class="!mb-0">Repayment schedule</h3>
          <Button type="button" variant="outline" size="xs" :disabled="downloading" @click="downloadSchedule">
            <Download /> {{ downloading ? 'Downloading…' : 'Download' }}
          </Button>
        </div>
        <div class="overflow-x-auto">
          <table class="schedule">
            <thead>
              <tr><th>No.</th><th>Due date</th><th class="num">Principal</th><th class="num">Interest</th><th class="num">Fees</th><th class="num">Amount paid</th><th class="num">Still owed</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in schedule" :key="item.period">
                <td>{{ item.period }}</td>
                <td>{{ formatDate(item.due_date) }}</td>
                <td class="num">{{ formatMoney(item.principal) }}</td>
                <td class="num">{{ formatMoney(item.interest) }}</td>
                <td class="num">{{ formatMoney(item.fees) }}</td>
                <td class="num">{{ formatMoney(item.paid) }}</td>
                <td class="num">{{ formatMoney(item.still_owed) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="flex flex-col gap-3">
        <h3>Restructure</h3>
        <label class="flex flex-col gap-1 font-medium" for="restructure-date">
          Restructure date
          <input id="restructure-date" v-model="form.restructured_on" type="date" :max="today()" :class="[field, 'max-w-48']" :aria-invalid="!!errors.restructured_on" />
          <span v-if="errors.restructured_on" class="text-xs font-normal text-destructive">{{ errors.restructured_on[0] }}</span>
        </label>
        <label class="flex flex-col gap-1 font-medium" for="restructure-reason">
          Reason <span class="sr-only">(required)</span>
          <textarea id="restructure-reason" v-model="form.reason" rows="3" maxlength="1000" required placeholder="Why the loan is being restructured" :class="field" :aria-invalid="!!errors.reason" />
          <span v-if="errors.reason" class="text-xs font-normal text-destructive">{{ errors.reason[0] }}</span>
        </label>
        <label class="flex items-start gap-2">
          <input v-model="confirmed" type="checkbox" class="mt-0.5 h-4 w-4 accent-brand" />
          <span>I understand that the principal still owed moves into the new instalment and the loan's schedule changes.</span>
        </label>
      </section>
    </div>
  </AppDrawer>
</template>

<style scoped>
.restructure h3 { margin-bottom: 6px; font-size: 13px; font-weight: 700; color: var(--color-navy, #1f2a5c); }
.restructure table { width: 100%; border-collapse: collapse; }
.restructure td, .restructure th { border: 1px solid var(--color-border, #e2e8f0); padding: 6px 8px; vertical-align: middle; }
.restructure .meta td { border-color: #94a3b8; }
.restructure th { background: #f8fafc; color: #64748b; font-size: 10px; font-weight: 600; text-align: left; text-transform: uppercase; letter-spacing: .04em; }
.restructure .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
:global(.dark) .restructure h3 { color: #fff; }
:global(.dark) .restructure th { background: transparent; }
</style>
