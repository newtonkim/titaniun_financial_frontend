<script setup lang="ts">
import type { PageParams } from '@/core/api/resource'
import { reactive, ref } from 'vue'
import { Plus, Search, Upload } from 'lucide-vue-next'
import ResourceTable, { type Column } from '@/core/components/ResourceTable.vue'
import StatusBadge from '@/core/components/StatusBadge.vue'
import { Button } from '@/core/components/ui/button'
import { Input } from '@/core/components/ui/input'
import { formatDate, formatEnum, formatMoney } from '@/core/utils/format'
import { useAuth } from '@/modules/auth/store'
import { loansApi } from '../api'
import LoanImportDrawer from '../components/LoanImportDrawer.vue'
import LoanRestructureDrawer from '../components/LoanRestructureDrawer.vue'
import { LOAN_STATUSES, type Loan, type LoanFilters } from '../types'

const filters = reactive<LoanFilters>({ search: '', status: '' })
const actionError = ref<string | null>(null)
const busyLoanId = ref<number | null>(null)
const importOpen = ref(false)
const restructureLoanId = ref<number | null>(null)
const restructureOpen = ref(false)
const table = ref<{ load: (page: number) => Promise<void>; reload: () => Promise<void> } | null>(null)
const { can } = useAuth()

const columns: Column<Loan>[] = [
  { key: 'loan_number', label: 'Loan #', sortable: true },
  { key: 'borrower', label: 'Borrower', sortable: true, value: (loan) => (loan.borrower ? loan.borrower.name : null) },
  { key: 'product', label: 'Product', sortable: true, value: (loan) => loan.product?.name },
  { key: 'principal', label: 'Principal', sortable: true, align: 'right', value: (loan) => formatMoney(loan.restructured_principal ?? loan.principal) },
  {
    key: 'outstanding_balance',
    label: 'Outstanding',
    sortable: true,
    align: 'right',
    value: (loan) => formatMoney(loan.outstanding_balance ?? loan.outstanding_principal),
  },
  { key: 'term', label: 'Term', sortable: true },
  { key: 'status', label: 'Status', sortable: true },
  { key: 'maturity_date', label: 'Matures', sortable: true, value: (loan) => formatDate(loan.maturity_date) },
]

async function run(loan: Loan, action: (id: number) => Promise<Loan>, reload: () => Promise<void>): Promise<void> {
  actionError.value = null
  busyLoanId.value = loan.id
  try {
    await action(loan.id)
    await reload()
  } catch (exception) {
    actionError.value = exception instanceof Error ? exception.message : 'Action failed.'
  } finally {
    busyLoanId.value = null
  }
}

const disburse = (id: number) => loansApi.disburse(id)

/** A loan is offered for restructuring once its last instalment, the maturity date, has fallen due. */
const dueForRestructure = (loan: Loan): boolean => !loan.maturity_date || loan.maturity_date.slice(0, 10) <= new Date().toLocaleDateString('en-CA')

function startRestructure(loan: Loan): void {
  restructureLoanId.value = loan.id
  restructureOpen.value = true
}
const fetchPage = (params: PageParams) => loansApi.list({ ...filters, ...params })
</script>

<template>
  <ResourceTable ref="table" title="Loans" description="Applications, approvals and the active loan book." :columns="columns" :filters="filters" :fetch="fetchPage">
    <template #actions>
      <Button v-if="can('loans.disburse')" variant="outline" size="sm" @click="importOpen = true"><Upload /> Import loans</Button>
      <Button as-child size="sm"><RouterLink :to="{ name: 'loans.create' }"><Plus /> New loan</RouterLink></Button>
    </template>
    <template #messages>
      <p v-if="actionError" role="alert" class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ actionError }}</p>
    </template>
    <template #filters>
      <div class="relative min-w-52 flex-1 lg:max-w-72">
        <Search class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input v-model="filters.search" type="search" aria-label="Search loans" placeholder="Loan number, borrower or phone" class="h-8 pl-8 text-sm" />
      </div>
      <select v-model="filters.status">
        <option value="">All statuses</option>
        <option v-for="status in LOAN_STATUSES" :key="status" :value="status">{{ formatEnum(status) }}</option>
      </select>
    </template>
    <template #cell-loan_number="{ row }">
      <RouterLink class="font-semibold text-navy underline-offset-2 hover:underline dark:text-white" :to="{ name: 'loans.show', params: { id: row.id } }">{{ row.loan_number }}</RouterLink>
    </template>
    <template #cell-status="{ row }"><StatusBadge :status="row.status" /></template>
    <template #row-actions="{ row, reload }">
      <Button as-child variant="outline" size="xs"><RouterLink :to="{ name: 'loans.show', params: { id: row.id } }">Open</RouterLink></Button>
      <Button v-if="can('loans.write_off') && row.status === 'disbursed' && dueForRestructure(row)" variant="outline" size="xs" class="text-destructive hover:text-destructive" @click="startRestructure(row)">Restructure</Button>
      <template v-if="!row.uses_workflow && row.status === 'pending'">
        <Button variant="outline" size="xs" :disabled="busyLoanId === row.id" @click="run(row, loansApi.approve, reload)">Approve</Button>
        <Button variant="outline" size="xs" class="text-destructive hover:text-destructive" :disabled="busyLoanId === row.id" @click="run(row, loansApi.reject, reload)">Reject</Button>
      </template>
      <Button v-else-if="!row.uses_workflow && row.status === 'approved'" variant="outline" size="xs" :disabled="busyLoanId === row.id" @click="run(row, disburse, reload)">Disburse</Button>
    </template>
  </ResourceTable>
  <LoanImportDrawer v-model:open="importOpen" @imported="table?.load(1)" />
  <LoanRestructureDrawer v-model:open="restructureOpen" :loan-id="restructureLoanId" @restructured="table?.reload()" />
</template>
