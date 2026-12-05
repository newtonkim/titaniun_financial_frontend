import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '@/core/api/http'
import type { Member } from '@/modules/members/types'
import { loanApplicationsApi, loanProductsApi, loansApi } from '../api'
import type {
  InterestMethod,
  LoanCollateralInput,
  LoanEligibility,
  LoanGuarantorInput,
  LoanOptions,
  LoanApplicationData,
  LoanChargeInput,
  LoanProduct,
  LoanProductPreview,
  StoreLoanPayload,
} from '../types'

export function useLoanApplication() {
  const route = useRoute()
  const router = useRouter()
  const editingId = computed(() => (route.name === 'loans.edit' ? Number(route.params.id) : null))
  const step = ref(1)
  const loading = ref(true)
  const loadingError = ref('')
  const busy = ref(false)
  const message = ref('')
  const errors = ref<Record<string, string[]>>({})
  const member = ref<Member | null>(null)
  const products = ref<LoanProduct[]>([])
  const options = ref<LoanOptions>({ officers: [], committee_votes_required: 1 })
  const blankApplication = (): LoanApplicationData => ({
    applicant_type: 'individual',
    display_name: '',
    national_id: '',
    date_of_birth: '',
    employer: '',
    occupation: '',
    address: '',
    district: '',
    phone: '',
    email: '',
    business_registration_number: '',
    business_activity: '',
    signatory_name: '',
    signatory_title: '',
    signatory_national_id: '',
    declaration_accepted: false,
    declaration_name: '',
  })
  const form = reactive({
    application_type: 'standard' as 'standard' | 'continuing',
    agreement_date: '',
    first_repayment_date: '',
    application_data: blankApplication(),
    charges: [] as LoanChargeInput[],
    loan_product_id: null as number | null,
    loan_officer_id: null as number | null,
    commission_member_ids: [] as number[],
    interest_method: 'flat' as InterestMethod,
    principal: '',
    term: '' as number | string,
    purpose: '',
    repayment_source: '',
    collaterals: [] as LoanCollateralInput[],
    guarantors: [] as LoanGuarantorInput[],
  })
  const guarantorNames = ref<Record<number, string>>({})
  const product = computed(() => products.value.find((item) => item.id === form.loan_product_id) ?? null)
  const preview = ref<LoanProductPreview | null>(null)
  const eligibility = ref<LoanEligibility | null>(null)
  const checking = ref(false)
  const previewError = ref('')
  const eligibilityError = ref('')
  let timer: ReturnType<typeof setTimeout> | undefined
  let sequence = 0
  let disposed = false
  let loadSequence = 0

  function payload(): StoreLoanPayload {
    return {
      application_type: form.application_type,
      agreement_date: form.application_type === 'continuing' ? form.agreement_date || null : null,
      first_repayment_date: form.application_type === 'continuing' ? form.first_repayment_date || null : null,
      member_id: member.value?.id ?? 0,
      application_data: { ...form.application_data },
      charges: form.charges.map(({ from_product: _fromProduct, ...charge }) => charge),
      loan_product_id: form.loan_product_id ?? 0,
      loan_officer_id: form.loan_officer_id,
      // Only guarantors still on the application can share the commission.
      commission_member_ids: form.commission_member_ids.filter((id) => form.guarantors.some((item) => item.member_id === id)),
      interest_method: form.interest_method,
      principal: String(form.principal),
      term: Number(form.term),
      purpose: form.purpose.trim(),
      repayment_source: form.repayment_source.trim(),
      collaterals: form.collaterals,
      guarantors: form.guarantors,
    }
  }
  async function load(): Promise<void> {
    const current = ++loadSequence
    loading.value = true
    loadingError.value = ''
    try {
      const [listedProducts, workflowOptions] = await Promise.all([
        loanProductsApi.list({ active: true, per_page: 100 }),
        loansApi.options(),
      ])
      if (disposed || current !== loadSequence) return
      products.value = listedProducts.data
      options.value = workflowOptions
      if (editingId.value) {
        const loan = await loansApi.show(editingId.value)
        if (disposed || current !== loadSequence) return
        if (!loan.available_actions?.includes('edit'))
          throw new Error(
            'This application can no longer be edited. Open the saved application to continue its workflow.',
          )
        if (loan.product && !products.value.some((item) => item.id === loan.product?.id))
          products.value.push(loan.product)
        member.value = loan.borrower ?? null
        Object.assign(form, {
          application_type: loan.application_type ?? 'standard',
          agreement_date: loan.agreement_date ?? '',
          first_repayment_date: loan.first_repayment_date ?? '',
          application_data: { ...blankApplication(), ...(loan.application_data ?? {}) },
          charges: (loan.charges ?? []).map(
            ({ name, amount, frequency, collection, chart_of_account_id }) => ({
              name,
              amount,
              frequency,
              collection,
              chart_of_account_id,
            }),
          ),
          loan_product_id: loan.loan_product_id,
          loan_officer_id: loan.loan_officer_id,
          commission_member_ids: [...(loan.commission_member_ids ?? [])],
          interest_method: loan.interest_method ?? loan.product?.interest_method ?? 'flat',
          principal: loan.principal,
          term: loan.term,
          purpose: loan.purpose ?? '',
          repayment_source: loan.repayment_source ?? '',
          collaterals: (loan.collaterals ?? []).map(
            ({ asset_type, description, estimated_value, notes }) => ({
              asset_type,
              description,
              estimated_value,
              notes: notes ?? '',
            }),
          ),
          guarantors: (loan.guarantors ?? []).map(({ member_id, guaranteed_amount }) => ({
            member_id,
            guaranteed_amount,
          })),
        })
        guarantorNames.value = Object.fromEntries(
          (loan.guarantors ?? []).map((item) => [item.member_id, item.member.name]),
        )
      }
    } catch (error) {
      loadingError.value = error instanceof Error ? error.message : 'Could not load the application form.'
    } finally {
      if (current === loadSequence) loading.value = false
    }
  }
  watch(
    () => form.loan_product_id,
    () => {
      if (!editingId.value && !loading.value && product.value) form.term = product.value.max_term
      if (!editingId.value && !loading.value) applyProductCharges()
    },
  )

  /** The product's active charges, worked out for the amount requested. */
  function productChargeAmount(calculation: 'flat' | 'percentage', value: string): string {
    if (calculation === 'flat') return Number(value).toFixed(2)
    const principal = Number(form.principal)
    return Number.isFinite(principal) && principal > 0 ? ((principal * Number(value)) / 100).toFixed(2) : ''
  }

  /** A new application starts with its product's charges; changing product swaps them for the new one's. */
  function applyProductCharges() {
    form.charges = [
      ...form.charges.filter((charge) => !charge.from_product),
      ...(product.value?.charges ?? [])
        .filter((charge) => charge.is_active !== false)
        .map((charge): LoanChargeInput => {
          const amount = productChargeAmount(charge.calculation, charge.value)
          return {
            name: charge.name,
            amount,
            frequency: charge.frequency,
            collection: charge.collection,
            chart_of_account_id: charge.chart_of_account_id,
            from_product: { id: charge.id, calculation: charge.calculation, value: charge.value, amount },
          }
        }),
    ]
  }

  // Percentage charges follow the amount requested, unless staff have set their own figure.
  watch(
    () => form.principal,
    () => {
      for (const charge of form.charges) {
        const source = charge.from_product
        if (source?.calculation !== 'percentage' || charge.amount !== source.amount) continue
        charge.amount = productChargeAmount('percentage', source.value)
        source.amount = charge.amount
      }
    },
  )
  function validate(target: number): boolean {
    const found: Record<string, string[]> = {}
    if (!member.value) found.member_id = ['Select an active member.']
    if (!product.value) found.loan_product_id = ['Select a loan product.']
    if (!form.loan_officer_id) found.loan_officer_id = ['Assign a loan officer.']
    if (target >= 2) {
      const amount = Number(form.principal)
      const term = Number(form.term)
      if (!Number.isFinite(amount) || amount <= 0) found.principal = ['Enter an amount greater than zero.']
      else if (
        product.value &&
        (amount < Number(product.value.min_amount) ||
          (product.value.max_amount !== null && amount > Number(product.value.max_amount)))
      )
        found.principal = ['The amount must be within this product’s limits.']
      if (
        !Number.isInteger(term) ||
        term < 1 ||
        (product.value && (term < product.value.min_term || term > product.value.max_term))
      )
        found.term = ['Enter a whole number of periods within this product’s limits.']
      if (!form.purpose.trim()) found.purpose = ['Describe the purpose of the loan.']
      if (form.guarantors.some((item) => item.member_id === member.value?.id))
        found.guarantors = ['The borrower cannot guarantee their own loan.']
    }
    errors.value = found
    if (Object.keys(found).length) {
      message.value = 'Please correct the highlighted details.'
      return false
    }
    message.value = ''
    return true
  }
  function goTo(target: number): void {
    if (busy.value) return
    if (target < step.value || validate(target - 1)) step.value = target
  }
  async function refresh(): Promise<void> {
    const current = ++sequence
    preview.value = null
    eligibility.value = null
    previewError.value = ''
    eligibilityError.value = ''
    if (
      !product.value ||
      !member.value ||
      !(Number(form.principal) > 0) ||
      !Number.isInteger(Number(form.term)) ||
      !(Number(form.term) > 0)
    ) {
      checking.value = false
      return
    }
    checking.value = true
    const results = await Promise.allSettled([
      form.application_type === 'continuing'
        ? loanApplicationsApi.preview(payload())
        : loanProductsApi.preview({
            ...product.value,
            interest_method: form.interest_method,
            preview_amount: Number(form.principal),
            preview_term: Number(form.term),
          }),
      loansApi.eligibility(payload()),
    ])
    if (current !== sequence || disposed) return
    if (results[0].status === 'fulfilled') preview.value = results[0].value
    else
      previewError.value =
        results[0].reason instanceof ApiError
          ? Object.values(results[0].reason.errors).flat().join(' ') || results[0].reason.message
          : 'The repayment preview could not be calculated. Try again.'
    if (results[1].status === 'fulfilled') eligibility.value = results[1].value
    else eligibilityError.value = 'Eligibility could not be checked. Try again before submitting.'
    checking.value = false
  }
  watch(
    [
      () => member.value?.id,
      () => form.loan_product_id,
      () => form.principal,
      () => form.interest_method,
      () => form.term,
      () => form.collaterals,
      () => form.guarantors,
      () => form.charges,
      () => form.application_type,
      () => form.agreement_date,
      () => form.first_repayment_date,
    ],
    () => {
      ++sequence
      clearTimeout(timer)
      preview.value = null
      eligibility.value = null
      checking.value = false
      timer = setTimeout(refresh, 350)
    },
    { deep: true },
  )
  async function save(submit: boolean): Promise<void> {
    if (busy.value || !validate(2)) {
      if (
        Object.keys(errors.value).some((key) =>
          ['member_id', 'loan_product_id', 'loan_officer_id'].includes(key),
        )
      )
        step.value = 1
      else step.value = 2
      return
    }
    if (submit && (!eligibility.value?.eligible || checking.value)) {
      message.value = 'Resolve the eligibility checks before submitting. You can still save a draft.'
      return
    }
    if (
      submit &&
      form.application_type === 'continuing' &&
      (!form.agreement_date ||
        !form.first_repayment_date ||
        form.first_repayment_date <= form.agreement_date ||
        !preview.value ||
        previewError.value)
    ) {
      message.value = 'Complete the agreement dates and resolve the repayment schedule before submitting.'
      return
    }
    busy.value = true
    errors.value = {}
    message.value = ''
    let savedId: number | null = null
    try {
      const loan = editingId.value
        ? await loansApi.update(editingId.value, payload())
        : await loansApi.create(payload())
      savedId = loan.id
      if (submit) await loansApi.workflow(loan.id, 'submit')
      await router.push({
        name: 'loans.show',
        params: { id: loan.id },
        query: { saved: submit ? 'submitted' : 'draft' },
      })
    } catch (error) {
      if (savedId) {
        await router.replace({
          name: 'loans.show',
          params: { id: savedId },
          query: {
            warning:
              'The draft was saved, but submission was not completed. ' +
              (error instanceof Error ? error.message : 'Review the application and try again.'),
          },
        })
      } else {
        if (error instanceof ApiError) errors.value = error.errors
        message.value = error instanceof Error ? error.message : 'The application could not be saved.'
        step.value = Object.keys(errors.value).some((key) =>
          ['member_id', 'loan_product_id', 'loan_officer_id'].includes(key),
        )
          ? 1
          : 2
      }
    } finally {
      busy.value = false
    }
  }
  watch(editingId, () => {
    member.value = null
    step.value = 1
    message.value = ''
    errors.value = {}
    Object.assign(form, {
      application_type: 'standard',
      agreement_date: '',
      first_repayment_date: '',
      application_data: blankApplication(),
      charges: [],
      loan_product_id: null,
      loan_officer_id: null,
      principal: '',
      term: '',
      purpose: '',
      repayment_source: '',
      collaterals: [],
      guarantors: [],
    })
    guarantorNames.value = {}
    void load()
  })
  onMounted(load)
  onBeforeUnmount(() => {
    disposed = true
    ++sequence
    clearTimeout(timer)
  })
  return {
    editingId,
    step,
    loading,
    loadingError,
    busy,
    message,
    errors,
    member,
    products,
    options,
    form,
    guarantorNames,
    product,
    preview,
    eligibility,
    checking,
    previewError,
    eligibilityError,
    load,
    goTo,
    refresh,
    save,
  }
}
