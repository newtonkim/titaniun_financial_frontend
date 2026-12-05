import { http, request } from '@/core/api/http'
import type { Wrapped } from '@/core/api/types'
import { shrinkImage } from '@/core/utils/image'
import type { User } from '@/modules/auth/types'

export interface UpdateProfilePayload {
  name: string
  email: string
}

export interface UpdatePasswordPayload {
  current_password: string
  password: string
  password_confirmation: string
}

export const settingsApi = {
  updateProfile: (payload: UpdateProfilePayload) => http.patch<Wrapped<User>>('/user', payload).then((response) => response.data),
  /** Store a profile photo on the account, so it shows on every device. */
  uploadAvatar: async (file: File) => {
    const body = new FormData()
    body.append('avatar', await shrinkImage(file))
    return http.post<Wrapped<User>>('/user/avatar', body).then((response) => response.data)
  },
  removeAvatar: () => http.delete<Wrapped<User>>('/user/avatar').then((response) => response.data),
  /** Signs out every other device; this session stays signed in. */
  updatePassword: (payload: UpdatePasswordPayload) => request<{ message: string }>('PUT', '/user/password', { body: payload }),
}
