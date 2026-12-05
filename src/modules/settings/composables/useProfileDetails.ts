import { readonly, ref, type Ref } from 'vue'

interface ProfileDetails {
  dateOfBirth: string
  phone: string
  country: string
  city: string
  postalCode: string
  photo: string
  jobTitle: string
  department: string
  timeZone: string
  officeLocation: string
}

const emptyDetails: ProfileDetails = {
  dateOfBirth: '', phone: '', country: '', city: '', postalCode: '', photo: '',
  jobTitle: '', department: '', timeZone: '', officeLocation: '',
}

/** One state per user, so every view (profile page, top bar) sees a saved change at once. */
const sharedDetails = new Map<number, Ref<ProfileDetails>>()

/** Additional profile fields are local until the account API supports them. */
export function useProfileDetails(userId: number) {
  const storageKey = `titanium.profile-details.${userId}`

  function readDetails(): ProfileDetails {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      const details = { ...emptyDetails }
      if (stored && typeof stored === 'object') {
        for (const key of Object.keys(details) as (keyof ProfileDetails)[]) {
          const value = (stored as Record<string, unknown>)[key]
          if (typeof value === 'string') details[key] = value
        }
        if (!Object.hasOwn(stored, 'officeLocation')) {
          details.officeLocation = [details.city, details.country].filter(Boolean).join(', ')
        }
      }
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(details.photo)) details.photo = ''
      if (details.timeZone) {
        try {
          new Intl.DateTimeFormat('en', { timeZone: details.timeZone })
        } catch {
          details.timeZone = ''
        }
      }
      return details
    } catch {
      return { ...emptyDetails }
    }
  }

  let details = sharedDetails.get(userId)
  if (!details) {
    details = ref(readDetails())
    sharedDetails.set(userId, details)
  }
  const state = details

  function saveDetails(changes: Partial<ProfileDetails>): void {
    const updated = { ...state.value, ...changes }
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated))
    } catch {
      throw new Error('These details could not be saved on this browser. Check that browser storage is available or try a smaller photo.')
    }
    state.value = updated
  }

  return { details: readonly(state), saveDetails }
}
