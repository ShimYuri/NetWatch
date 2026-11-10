import { useEffect, useRef, useState } from 'react'
import {
  enableSnmp,
  getSnmp,
  testSnmp,
  disableSnmp,
} from '../../api/trafficApi'
import { getApiError } from '../../api/client'
import { useMonitoring } from '../../context/MonitoringContext'
import type { SnmpView } from '../../types/traffic'
import { formatDate } from '../../utils/format'
import { mergeSnmpView, snmpApprovalKey } from '../../utils/snmp'
import './traffic.css'
const labels = {
  NOT_CONFIGURED: '미설정 · 요청 없음',
  CONNECTED: 'SNMP 응답 확인',
  TIMEOUT: '응답 시간 초과',
  AUTH_FAILED: '인증 또는 접근 권한 확인 필요',
  UNSUPPORTED: '표준 MIB 측정 미지원',
  STALE: '최신 수집 확인 불가',
}
export function SnmpPanel({ deviceId }: { deviceId: number }) {
  const { refresh } = useMonitoring()
  const [view, setView] = useState<SnmpView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [approval, setApproval] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const request = useRef<AbortController | null>(null)
  const approvalKey = view ? snmpApprovalKey(view) : null
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const incoming = await getSnmp(deviceId, controller.signal)
        if (!controller.signal.aborted) {
          setView((current) => mergeSnmpView(current, incoming))
          setError(null)
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void load(), 5000)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [deviceId, retry])
  async function action(kind: 'enable' | 'test' | 'disable') {
    if (
      !view ||
      busy ||
      (kind === 'enable' && approval !== approvalKey)
    )
      return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      const result =
        kind === 'enable'
          ? await enableSnmp(view, controller.signal)
          : kind === 'test'
            ? await testSnmp(deviceId, controller.signal)
            : await disableSnmp(deviceId, controller.signal)
      if (!controller.signal.aborted) {
        setView((current) => mergeSnmpView(current, result))
        setApproval(null)
        setError(null)
        await refresh()
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false)
        setRetry((n) => n + 1)
      }
    }
  }
  return (
    <section className="panel snmp-panel" aria-label="SNMP 상세 관제">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">READ-ONLY DEVICE TELEMETRY</span>
          <h2>SNMP 상세 관제</h2>
        </div>
        <span className="source-badge">
          {view ? labels[view.status] : '상태 조회 중'}
        </span>
      </div>
      <div className="snmp-content">
        <p>
          Ping 관제와 별개로 IF-MIB를 읽습니다. 지원 여부가 확인되지 않은
          장비에는 요청하지 않습니다. GAPD-7300의 SNMP 지원은 확인되지
          않았습니다.
        </p>
        {error && (
          <div className="notice warning" role="alert">
            {error} 실행 요청을 자동 재전송하지 않습니다.
          </div>
        )}
        {view && (
          <>
            <dl className="snmp-facts">
              <div>
                <dt>승인 대상 IP</dt>
                <dd>{view.expectedIp}</dd>
              </div>
              <div>
                <dt>서버 프로필</dt>
                <dd>{view.profileId ?? '미설정'}</dd>
              </div>
              <div>
                <dt>지원 프로토콜</dt>
                <dd>
                  {view.protocol === 'V3'
                    ? 'SNMPv3 · SHA-256 / AES-128 authPriv'
                    : view.protocol === 'V2C'
                      ? 'SNMPv2c · 평문 · 명시적 허용 필요'
                      : 'Ping/로컬 관제 유지'}
                </dd>
              </div>
              <div>
                <dt>마지막 SNMP 검사</dt>
                <dd>{formatDate(view.lastCheckedAt)}</dd>
              </div>
              <div>
                <dt>sysUpTime</dt>
                <dd>
                  {view.uptimeTicks === null
                    ? '데이터 없음'
                    : `${Math.floor(view.uptimeTicks / 100)}초 · 관리 에이전트 기동 기준`}
                </dd>
              </div>
            </dl>
            {view.sysDescr && (
              <p className="snmp-description">sysDescr: {view.sysDescr}</p>
            )}
            {view.errorCode && (
              <p className="traffic-error">수집 결과: {view.errorCode}</p>
            )}
            {!view.configurationReady && (
              <div className="notice">
                서버의 환경 변수·외부 설정에 장비 ID, 확인된 IP, SNMPv3 자격
                증명을 먼저 지정하세요. 비밀번호 입력·조회 API는 제공하지
                않습니다. 설정만으로 통신하지 않으며, 아래에서 별도 승인해야
                합니다. CPU·메모리는 현재 수집 미지원입니다.
              </div>
            )}
            {view.configurationReady && (
              <label className="snmp-consent">
                <input
                  type="checkbox"
                  checked={approval === approvalKey}
                  disabled={busy}
                  onChange={(e) =>
                    setApproval(
                      e.target.checked ? approvalKey : null,
                    )
                  }
                />
                <span>
                  이 장비의 관리 권한과 SNMP 지원을 확인했으며, 현재 개인
                  LAN에서 읽기 전용 연결 테스트와 10초 이상 간격의 주기 수집을
                  승인합니다. 네트워크가 바뀌면 다시 승인합니다.
                </span>
              </label>
            )}
            <div className="snmp-actions">
              <button
                className="button primary"
                disabled={
                  busy ||
                  !view.configurationReady ||
                  approval !== approvalKey
                }
                onClick={() => void action('enable')}
              >
                {busy ? '수집 처리 중…' : '승인 후 연결 테스트·수집'}
              </button>
              <button
                className="button secondary"
                disabled={busy || !view.enabled}
                onClick={() => void action('test')}
              >
                다시 연결 테스트
              </button>
              <button
                className="button secondary"
                disabled={busy || !view.enabled}
                onClick={() => void action('disable')}
              >
                SNMP 수집 중지
              </button>
            </div>
            <p>{view.message}</p>
          </>
        )}
      </div>
    </section>
  )
}
