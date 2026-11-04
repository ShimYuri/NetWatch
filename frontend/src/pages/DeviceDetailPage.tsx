import {
  useEffect,
  useState,
} from 'react'

import {
  Link,
  useParams,
} from 'react-router-dom'

import { getDevice } from '../api/deviceApi'
import type { Device } from '../types/device'


function DeviceDetailPage() {
  // /devices/:deviceId에서 deviceId 부분을 가져온다.
  const { deviceId } =
    useParams<{ deviceId: string }>()

  const [device, setDevice] =
    useState<Device | null>(null)

  const [loading, setLoading] =
    useState(true)

  const [error, setError] =
    useState<string | null>(null)


  useEffect(() => {
    const loadDevice = async () => {
      // URL에 deviceId가 없는 경우 요청할 수 없으므로 종료한다.
      if (!deviceId) {
        setError(
          '장비 ID를 확인할 수 없습니다.',
        )
        setLoading(false)
        return
      }

      // URL에서 가져온 값은 문자열이므로 number로 변환한다.
      const parsedDeviceId =
        Number(deviceId)

      if (Number.isNaN(parsedDeviceId)) {
        setError(
          '올바르지 않은 장비 ID입니다.',
        )
        setLoading(false)
        return
      }

      try {
        // 해당 ID의 장비 정보를 백엔드에서 조회한다.
        const fetchedDevice =
          await getDevice(parsedDeviceId)

        setDevice(fetchedDevice)
      } catch (error) {
        console.error(
          '장비 상세 정보를 불러오지 못했습니다.',
          error,
        )

        setError(
          '장비 상세 정보를 불러오지 못했습니다.',
        )
      } finally {
        setLoading(false)
      }
    }

    void loadDevice()
  }, [deviceId])


  // 모든 Hook 호출이 끝난 뒤 조건부 return을 사용한다.
  if (loading) {
    return (
      <div>
        장비 정보를 불러오는 중...
      </div>
    )
  }

  if (error) {
    return (
      <main>
        <p>{error}</p>

        <Link to="/">
          대시보드로 돌아가기
        </Link>
      </main>
    )
  }

  if (!device) {
    return (
      <main>
        <p>장비 정보가 없습니다.</p>

        <Link to="/">
          대시보드로 돌아가기
        </Link>
      </main>
    )
  }


  return (
    <main>
      {/* 대시보드로 돌아가는 임시 네비게이션 */}
      <Link to="/">
        ← Dashboard
      </Link>

      <h1>{device.name}</h1>

      <p>
        장비 상세 관제
      </p>


      <section>
        <h2>Device Information</h2>

        <dl>
          <dt>Status</dt>
          <dd>{device.status}</dd>

          <dt>Type</dt>
          <dd>{device.type}</dd>

          <dt>IP Address</dt>
          <dd>{device.ipAddress}</dd>

          <dt>Hostname</dt>
          <dd>
            {device.hostname ?? '-'}
          </dd>

          <dt>SNMP</dt>
          <dd>
            {device.snmpEnabled
              ? 'ON'
              : 'OFF'}
          </dd>

          <dt>Last Updated</dt>
          <dd>
            {new Date(
              device.updatedAt,
            ).toLocaleString()}
          </dd>
        </dl>
      </section>


      {/*
        다음 단계에서 여기에 추가할 영역:

        - Latency
        - Packet Loss
        - 실시간 Metric 차트
        - 장비 이벤트 이력
        - Interface 정보
      */}
    </main>
  )
}

export default DeviceDetailPage