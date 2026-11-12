import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  cancelDiscovery,
  getDiscoveryHistory,
  getDiscoveryScope,
  getDiscoverySession,
  startActiveDiscovery,
  startPassiveDiscovery,
} from '../../api/discoveryApi'
import { getApiError } from '../../api/client'
import { useConnected } from '../../context/ConnectedContext'
import type { DiscoveryScopeResponse, DiscoverySession } from '../../types/discovery'
import {
  discoveryProgress,
  discoveryStateLabel,
  isDiscoveryRunning,
  mergeDiscovery,
} from '../../utils/discovery'
import { formatDate } from '../../utils/format'

export function DiscoveryActions() {
  const { refresh } = useConnected()
  const [options, setOptions] = useState<DiscoveryScopeResponse | null>(null)
  const [session, setSession] = useState<DiscoverySession | null>(null)
  const [approval, setApproval] = useState<string | null>(null)
  const fingerprint = useRef('')
  const [error, setError] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const [retry, setRetry] = useState(0)
  const [now, setNow] = useState(Date.now)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const [scope, history] = await Promise.all([
          getDiscoveryScope(controller.signal),
          getDiscoveryHistory(controller.signal),
        ])
        const latest = history.find(isDiscoveryRunning) ?? history[0]
        const detail = latest ? await getDiscoverySession(latest.id, controller.signal) : null
        if (controller.signal.aborted) return
        if (fingerprint.current !== scope.scope.fingerprint) {
          setApproval(null)
          fingerprint.current = scope.scope.fingerprint
        }
        setOptions(scope)
        if (detail) setSession((current) => mergeDiscovery(current, detail))
        setError(null)
        setNow(Date.now())
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(() => void load(), 2000)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [retry])
  const scope = options?.scope
  const running = isDiscoveryRunning(session)
  const cooldown = session
    ? Math.max(
        0,
        Math.ceil((Date.parse(session.startedAt) + (options?.cooldownMs ?? 30000) - now) / 1000),
      )
    : 0
  const passiveCooldown = session ? Date.parse(session.startedAt) + 3000 > now : false
  async function run(kind: 'passive' | 'active' | 'cancel') {
    if (
      !scope ||
      posting ||
      (kind !== 'cancel' && running) ||
      (kind === 'active' && approval !== scope.fingerprint)
    )
      return
    const controller = new AbortController()
    request.current = controller
    setPosting(true)
    try {
      const result =
        kind === 'cancel' && session
          ? await cancelDiscovery(session.id, controller.signal)
          : kind === 'active'
            ? await startActiveDiscovery(scope.fingerprint, scope.activeCidr!, controller.signal)
            : await startPassiveDiscovery(scope.fingerprint, controller.signal)
      if (!controller.signal.aborted) {
        setSession((current) => mergeDiscovery(current, result))
        setApproval(null)
        setError(null)
        setRetry((n) => n + 1)
        void refresh()
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          `${getApiError(cause)} 실행 여부는 탐색 이력에서 확인하세요. 자동 재전송하지 않습니다.`,
        )
        setRetry((n) => n + 1)
      }
    } finally {
      if (!controller.signal.aborted) setPosting(false)
    }
  }
  return (
    <section className="panel connected-discovery" aria-label="공유 탐색 실행">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">DISCOVERY · SHARED COLLECTOR</span>
          <h2>내 네트워크에서 관측 새로고침</h2>
        </div>
        <Link className="text-link" to="/discovery">
          전체 탐색 이력 ↗
        </Link>
      </div>
      <div className="connected-discovery-body">
        <dl className="connected-network">
          <div>
            <dt>현재 인터페이스</dt>
            <dd>{scope?.network.interfaceName ?? '확인 중'}</dd>
          </div>
          <div>
            <dt>Neighbor 조회 범위</dt>
            <dd>{scope?.passiveCidr ?? '확인 불가'}</dd>
          </div>
          <div>
            <dt>능동 탐색 범위</dt>
            <dd>{scope?.activeCidr ?? '허용 범위 없음'}</dd>
          </div>
        </dl>
        <div className="connected-action-row">
          <p>
            Windows Neighbor 캐시를 읽습니다. 장비에 Ping을 보내지 않으며, 공유기의 전체 접속 명단을
            의미하지 않습니다.
          </p>
          <button
            className="button primary"
            disabled={!scope?.passiveAllowed || posting || running || passiveCooldown || !!error}
            onClick={() => void run('passive')}
          >
            이웃 캐시 새로고침
          </button>
        </div>
        {scope?.blockedReason && <div className="notice warning">{scope.blockedReason}</div>}
        <details className="connected-active">
          <summary>승인 후 능동 탐색</summary>
          <p>
            소유·관리 권한이 있는 현재 사설망의 최대 /24만 ICMP로 검사합니다. 포트 스캔·SNMP·공유기
            관리자 요청은 보내지 않습니다.
          </p>
          <label className="connected-check">
            <input
              type="checkbox"
              aria-label="개인 서브넷 탐색 승인"
              checked={!!scope && approval === scope.fingerprint}
              disabled={!scope?.activeAllowed || posting || running}
              onChange={(e) => setApproval(e.target.checked && scope ? scope.fingerprint : null)}
            />
            <span>
              {scope?.activeCidr ?? '확인 필요'}의 최대 {scope?.targetCount ?? 0}개 주소 탐색을
              승인합니다. 네트워크 변경 시 다시 승인합니다.
            </span>
          </label>
          <div className="connected-action-row">
            <button
              className="button secondary"
              disabled={
                !scope?.activeAllowed ||
                approval !== scope.fingerprint ||
                posting ||
                running ||
                !!error ||
                cooldown > 0
              }
              onClick={() => void run('active')}
            >
              승인한 범위 탐색
            </button>
            <small>
              동시 {options?.concurrency ?? 4}개 · 초당 {options?.requestsPerSecond ?? 4}회 · 요청{' '}
              {options ? options.probeTimeoutMs / 1000 : '—'}초
              {cooldown > 0 ? ` · 재실행 대기 ${cooldown}초` : ''}
            </small>
          </div>
        </details>
        {session && (
          <div className="connected-progress" role="status">
            <span>
              {discoveryStateLabel[session.state]} · {session.processedCount}/{session.totalCount} ·{' '}
              {formatDate(session.startedAt)}
            </span>
            <progress
              value={session.processedCount}
              max={session.totalCount || 1}
              aria-label="Connected Devices 탐색 진행률"
            />
            <small>
              {session.message} {session.mode === 'ACTIVE' && `${discoveryProgress(session)}%`}
            </small>
            {running && (
              <button
                className="button secondary"
                disabled={posting || session.state === 'CANCELLING'}
                onClick={() => void run('cancel')}
              >
                탐색 취소
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="notice warning" role="alert">
            {error}
            <button className="text-link" onClick={() => setRetry((n) => n + 1)}>
              범위 다시 조회
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
