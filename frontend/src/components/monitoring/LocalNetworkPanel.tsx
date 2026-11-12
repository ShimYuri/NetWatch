import { useEffect, useRef, useState } from 'react'
import { getLocalNetwork, registerLocalNetwork, type LocalNetwork } from '../../api/localNetworkApi'
import { getApiError } from '../../api/client'
import { useMonitoring } from '../../context/MonitoringContext'
import { formatDate } from '../../utils/format'
import { Icon } from '../ui/Icon'
import './localNetwork.css'

const kindLabel: Record<string, string> = {
  ETHERNET: 'Ethernet',
  WIFI: 'Wi-Fi',
  VPN: 'VPN / 터널',
  VIRTUAL: '가상 어댑터',
  UNKNOWN: '종류 확인 불가',
}
export function LocalNetworkPanel() {
  const { devices, refresh } = useMonitoring()
  const [network, setNetwork] = useState<LocalNetwork | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [approved, setApproved] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const result = await getLocalNetwork(controller.signal)
        if (!controller.signal.aborted) {
          setNetwork(result)
          setError(null)
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void load(), 10000)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [retry])
  const router = devices.find((d) => d.localBinding === 'PRIMARY_GATEWAY')
  const local = devices.find((d) => d.localBinding === 'LOCAL_HOST')
  const changed = Boolean(router && network?.gateway && router.ipAddress !== network.gateway)
  async function register() {
    if (!approved || !network?.gateway || saving) return
    const controller = new AbortController()
    request.current = controller
    setSaving(true)
    try {
      await registerLocalNetwork(network.gateway, changed, controller.signal)
      if (!controller.signal.aborted) {
        await refresh()
        setApproved(false)
        setError(null)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setSaving(false)
    }
  }
  return (
    <section className="panel local-network-panel" aria-label="실제 로컬 네트워크 정보">
      <div className="local-network-heading">
        <div>
          <span className="eyebrow">LIVE LOCAL NETWORK</span>
          <h2>
            <Icon name="network" size={18} />
            실제 네트워크 <span className="source-badge">REAL</span>
          </h2>
        </div>
        <button className="button secondary" onClick={() => setRetry((n) => n + 1)}>
          <Icon name="refresh" size={14} />
          네트워크 재조회
        </button>
      </div>
      <dl className="local-network-facts">
        <div>
          <dt>활성 인터페이스</dt>
          <dd>
            {network?.interfaceName ?? '확인 불가'}
            <small>{kindLabel[network?.interfaceKind ?? 'UNKNOWN'] ?? '종류 확인 불가'}</small>
          </dd>
        </div>
        <div>
          <dt>PC IPv4 · DHCP 재조회</dt>
          <dd>{network?.ipv4 ?? '데이터 없음'}</dd>
        </div>
        <div>
          <dt>서브넷 마스크</dt>
          <dd>{network?.subnetMask ?? '데이터 없음'}</dd>
        </div>
        <div>
          <dt>기본 게이트웨이</dt>
          <dd>{network?.gateway ?? '확인 불가'}</dd>
        </div>
        <div>
          <dt>인터페이스·경로</dt>
          <dd>
            {error
              ? '조회 중단 · 마지막 값'
              : network?.error
                ? '수집 오류'
                : network?.connected
                  ? '연결 확인'
                  : '추가 확인 필요'}
          </dd>
        </div>
      </dl>
      <p className="local-network-note">
        백엔드 Windows PC 기준 · 마지막 확인 {network ? formatDate(network.checkedAt) : '조회 중'} ·
        PC는 자기 Ping 대신 인터페이스와 경로를 관측합니다.
      </p>
      {error && (
        <div className="notice warning" role="alert">
          {error} 기존 표시는 마지막 조회 값입니다.
        </div>
      )}
      {changed && (
        <div className="notice warning" role="alert">
          게이트웨이 변경 감지: 등록 주소 {router?.ipAddress} → 관측 주소 {network?.gateway}. 기존
          매핑을 자동 변경하지 않습니다. 장비를 확인한 후 연결하세요.
        </div>
      )}
      {(!router || !local || changed) && (
        <div className="local-network-registration">
          <label>
            <input
              type="checkbox"
              checked={approved}
              disabled={saving}
              onChange={(e) => setApproved(e.target.checked)}
            />
            관측한 게이트웨이와 실행 PC가 소유·관리 대상임을 확인했습니다.{' '}
            {changed
              ? '새 게이트웨이 주소에 매핑합니다.'
              : '기존 장비는 유지하고 로컬 관제에 연결합니다.'}
          </label>
          <button
            className="button primary"
            onClick={() => void register()}
            disabled={!approved || !network?.connected || saving || Boolean(error)}
          >
            {saving ? '연결 중…' : changed ? '게이트웨이 매핑 확인' : '실제 관제 대상 연결'}
          </button>
        </div>
      )}
      <details className="local-network-adapters">
        <summary>인터페이스 목록과 경로 제한 사항</summary>
        <ul>
          {network?.interfaces.map((a) => (
            <li key={a.index}>
              <strong>{a.name}</strong> · {kindLabel[a.kind] ?? '종류 확인 불가'} ·{' '}
              {a.up ? '연결됨' : '연결 안 됨'} · {a.ipv4.join(', ') || 'IPv4 없음'}
            </li>
          ))}
        </ul>
        <p>{network?.note ?? '정보 수집 중입니다.'}</p>
      </details>
    </section>
  )
}
