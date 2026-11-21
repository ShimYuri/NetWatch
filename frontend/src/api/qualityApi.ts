import { api } from './client'

export interface NetworkQuality {
  deviceId: number
  minutes: number
  attempts: number
  sampleCount: number
  successCount: number
  failureCount: number
  collectionErrorCount: number
  availabilityPercent: number | null
  packetLossPercent: number | null
  averageLatencyMs: number | null
  minLatencyMs: number | null
  maxLatencyMs: number | null
  firstMeasuredAt: string | null
  lastMeasuredAt: string | null
  windowStart: string
  windowEnd: string
}
export async function getNetworkQuality(id: number, minutes: number, signal: AbortSignal) {
  return (await api.get<NetworkQuality>(`/devices/${id}/quality`, { params: { minutes }, signal }))
    .data
}
