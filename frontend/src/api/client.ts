import axios from 'axios'

export const api = axios.create({ baseURL: '/api', timeout: 10000 })

export function getApiError(error: unknown): string {
  if (axios.isAxiosError<{ message?: string; fieldErrors?: Record<string, string> }>(error)) {
    return (
      Object.values(error.response?.data?.fieldErrors ?? {})[0] ??
      error.response?.data?.message ??
      '서버에 연결할 수 없습니다. 백엔드 실행 상태를 확인해 주세요.'
    )
  }
  return error instanceof Error ? error.message : '요청을 처리하지 못했습니다.'
}
