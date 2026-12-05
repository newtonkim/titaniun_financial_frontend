<script setup lang="ts">
import { ref, watch } from 'vue'
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert } from 'lucide-vue-next'
import { ApiError } from '@/core/api/http'
import AppDrawer from '@/core/components/AppDrawer.vue'
import { useAuth } from '@/modules/auth/store'
import { loanProductsApi, loansApi } from '../api'
import type { LoanImportResult, LoanProduct } from '../types'

/** Upload the loan register; valid rows become loans on the chosen product and failed rows are listed. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ imported: [] }>()

const file = ref<File | null>(null)
const productId = ref<number | null>(null)
const officerId = ref<number | null>(null)
const registerMissing = ref(false)
const { can } = useAuth()
const products = ref<LoanProduct[]>([])
const officers = ref<{ id: number; name: string }[]>([])
const uploading = ref(false)
const downloading = ref(false)
const message = ref('')
const result = ref<LoanImportResult | null>(null)

watch(open, async (isOpen) => {
  if (!isOpen) return
  file.value = null
  registerMissing.value = false
  message.value = ''
  result.value = null
  try {
    const [list, options] = await Promise.all([loanProductsApi.list({ active: true, per_page: 100 }), loansApi.options()])
    products.value = list.data
    officers.value = options.officers
  } catch {
    message.value = 'Failed to load loan products and officers.'
  }
})

function pick(event: Event): void {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null
  result.value = null
}

async function downloadTemplate(): Promise<void> {
  downloading.value = true
  try {
    await loansApi.downloadImportTemplate()
  } catch {
    message.value = 'Failed to download the template.'
  } finally {
    downloading.value = false
  }
}

async function upload(): Promise<void> {
  if (!productId.value) {
    message.value = 'Choose the loan product these loans are on.'
    return
  }
  if (!file.value) {
    message.value = 'Choose a spreadsheet to import.'
    return
  }

  uploading.value = true
  message.value = ''
  try {
    result.value = await loansApi.import(file.value, productId.value, officerId.value, registerMissing.value)
    if (result.value.imported > 0) emit('imported')
  } catch (e) {
    message.value =
      e instanceof ApiError ? (Object.values(e.errors).flat()[0] ?? e.message) : 'Failed to import loans.'
  } finally {
    uploading.value = false
  }
}

const select = 'mt-2 w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm text-foreground'
</script>

<template>
  <AppDrawer
    v-model:open="open"
    title="Import loans"
    description="Bring in loans made before the system from the loan register."
    :loading="uploading"
    save-button-text="Import"
    save-loading-text="Importing..."
    @save="upload"
  >
    <div class="flex flex-col gap-5">
      <p v-if="message" role="alert" class="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-900/20 dark:text-rose-300">
        {{ message }}
      </p>

      <div class="rounded-lg border border-border bg-background p-5">
        <p class="text-sm font-semibold text-foreground">1. Download the template</p>
        <p class="mt-1 text-xs text-muted-foreground">
          One loan per row, laid out like the loan register. Borrowers are matched to existing members by national ID,
          else by contact: import members first, or register missing borrowers below. STATUS is ACTIVE (still being repaid, owing the full total) or
          CLEARED (fully repaid). The term runs monthly from DATE to DUE DATE; TOTAL AMOUNT must equal principal,
          interest, additional interest and charges.
        </p>
        <p class="mt-2 text-xs text-muted-foreground">
          Commission owed on a loan goes in COMMISSION AMOUNT, with the COMMISSION FIRST NAME and COMMISSION LAST NAME of
          the staff member or member who receives it. It is recorded in commissions with the loan and paid out once the
          loan is cleared. Leave all three blank for no commission.
        </p>
        <button
          type="button"
          :disabled="downloading"
          class="mt-3 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 disabled:opacity-50 dark:text-neutral-200 dark:hover:bg-neutral-800"
          @click="downloadTemplate"
        >
          <Download class="h-4 w-4" />
          {{ downloading ? 'Downloading...' : 'Loan Template' }}
        </button>
      </div>

      <div class="rounded-lg border border-border bg-background p-5">
        <p class="text-sm font-semibold text-foreground">2. Choose the product and officer</p>
        <label class="mt-3 block text-sm font-medium text-neutral-700 dark:text-neutral-300" for="loan-import-product">
          Loan product <span class="text-red-500">*</span>
          <select id="loan-import-product" v-model="productId" :class="select">
            <option :value="null" disabled>Select the product these loans are on</option>
            <option v-for="product in products" :key="product.id" :value="product.id">{{ product.name }}</option>
          </select>
        </label>
        <label class="mt-3 block text-sm font-medium text-neutral-700 dark:text-neutral-300" for="loan-import-officer">
          Loan officer
          <select id="loan-import-officer" v-model="officerId" :class="select">
            <option :value="null">No officer: no commission on these loans</option>
            <option v-for="officer in officers" :key="officer.id" :value="officer.id">{{ officer.name }}</option>
          </select>
        </label>
        <p class="mt-1 text-xs text-muted-foreground">
          The officer earns the product's commission on interest repaid from now on, except on rows that name their own
          commission.
        </p>
        <label v-if="can('members.manage')" class="mt-4 flex items-start gap-3 text-sm text-neutral-700 dark:text-neutral-300">
          <input v-model="registerMissing" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-border accent-brand" />
          <span>
            Register borrowers who aren't members yet
            <span class="block text-xs text-muted-foreground">
              Uses the row's NAME, NATIONAL IDENTIFICATION and CONTACT (required). Gender, marital status, nationality and
              address are left blank for staff to complete on each member's profile.
            </span>
          </span>
        </label>
      </div>

      <div class="rounded-lg border border-border bg-background p-5">
        <p class="text-sm font-semibold text-foreground">3. Upload the completed sheet</p>
        <label class="mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border px-4 py-8 text-center transition-colors hover:border-brand">
          <FileSpreadsheet class="h-8 w-8 text-muted-foreground" />
          <span class="text-sm font-medium text-neutral-700 dark:text-neutral-200">{{ file ? file.name : 'Choose an .xlsx, .xls or .csv file' }}</span>
          <input type="file" accept=".xlsx,.xls,.csv" class="sr-only" @change="pick" />
        </label>
      </div>

      <div v-if="result" class="rounded-lg border border-border bg-background p-5">
        <p class="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 class="h-4 w-4" /> {{ result.imported }} loan{{ result.imported === 1 ? '' : 's' }} imported
        </p>
        <p v-if="result.registered" class="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
          {{ result.registered }} new member{{ result.registered === 1 ? '' : 's' }} registered. Complete their gender, marital
          status, nationality and address on their profiles.
        </p>
        <template v-if="result.failed">
          <p class="mt-3 flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
            <TriangleAlert class="h-4 w-4" /> {{ result.failed }} row{{ result.failed === 1 ? '' : 's' }} skipped
          </p>
          <ul class="mt-2 max-h-64 space-y-2 overflow-y-auto text-xs">
            <li v-for="failure in result.failures" :key="failure.row" class="rounded-lg bg-amber-50 px-3 py-2 text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
              <span class="font-semibold">Row {{ failure.row }}:</span>
              {{ Object.values(failure.errors).flat().join(' ') }}
            </li>
          </ul>
        </template>
      </div>
    </div>
  </AppDrawer>
</template>
