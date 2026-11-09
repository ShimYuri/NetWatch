import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  getDiscoveryScope,
  getDiscoveryHistory,
  getDiscoverySession,
  startPassiveDiscovery,
  startActiveDiscovery,
  cancelDiscovery,
} from '../api/discoveryApi'
import { createDevice } from '../api/deviceApi'
import { getApiError } from '../api/client'
import { useMonitoring } from '../context/MonitoringContext'
import type {
  DiscoveryCandidate,
  DiscoveryScopeResponse,
  DiscoverySession,
} from '../types/discovery'
import {
  discoveryMethodLabel,
  discoveryResponseLabel,
  discoveryStateLabel,
  discoveryProgress,
  filterDiscoveryCandidates,
  isDiscoveryRunning,
  mergeDiscovery,
} from '../utils/discovery'
import { formatDate, formatLatency, typeLabel } from '../utils/format'
import { DeviceForm } from '../components/devices/DeviceForm'
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from '../components/ui/PageState'
import { Icon } from '../components/ui/Icon'
import '../components/discovery/discovery.css'

export default function DiscoveryPage() {
  const { devices, refresh } = useMonitoring()
  const [params, setParams] = useSearchParams()
  const requestedId = Number(params.get('session'))
  const selectedId =
    Number.isSafeInteger(requestedId) && requestedId > 0 ? requestedId : null
  const [options, setOptions] = useState<DiscoveryScopeResponse | null>(null)
  const [history, setHistory] = useState<DiscoverySession[]>([])
  const [session, setSession] = useState<DiscoverySession | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [posting, setPosting] = useState(false)
  const [approval, setApproval] = useState<string | null>(null)
  const lastFingerprint = useRef<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [inspectedId, setInspectedId] = useState<number | null>(null)
  const [editor, setEditor] = useState<DiscoveryCandidate | null>(null)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => () => request.current?.abort(), [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const [scope, rows] = await Promise.all([
          getDiscoveryScope(controller.signal),
          getDiscoveryHistory(controller.signal),
        ])
        if (controller.signal.aborted) return
        // DHCP·인터페이스 변경 후에는 이전 체크박스 승인을 절대 재사용하지 않는다.
        if (lastFingerprint.current !== scope.scope.fingerprint) {
          setApproval(null)
          lastFingerprint.current = scope.scope.fingerprint
        }
        setOptions(scope)
        setHistory(rows)
        setError(null)
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
          timer = setTimeout(() => void load(), 5000)
        }
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [retry])
  const id = selectedId ?? history[0]?.id ?? null
  useEffect(() => {
    if (id === null) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const incoming = await getDiscoverySession(id!, controller.signal)
        if (controller.signal.aborted) return
        setSession((current) => mergeDiscovery(current, incoming))
        setDetailError(null)
        if (isDiscoveryRunning(incoming))
          timer = setTimeout(() => void load(), 1000)
      } catch (cause) {
        if (!controller.signal.aborted) {
          setDetailError(getApiError(cause))
          timer = setTimeout(() => void load(), 3000)
        }
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [id, retry])
  const current = session?.id === id ? session : null
  const activeRun = isDiscoveryRunning(current)
    ? current
    : history.find(isDiscoveryRunning)
  const scope = options?.scope
  const latestStart = Math.max(
    history[0] ? Date.parse(history[0].startedAt) : 0,
    current ? Date.parse(current.startedAt) : 0,
  )
  const cooldown = (ms: number) =>
    Math.max(0, Math.ceil((latestStart + ms - now) / 1000))
  const rows = useMemo(
    () => filterDiscoveryCandidates(current?.candidates ?? [], query, status),
    [current, query, status],
  )
  const inspected = current?.candidates.find((c) => c.id === inspectedId)
  async function start(active: boolean) {
    if (
      !scope ||
      posting ||
      activeRun ||
      (active && approval !== scope.fingerprint)
    )
      return
    const controller = new AbortController()
    request.current = controller
    setPosting(true)
    setError(null)
    try {
      const created = active
        ? await startActiveDiscovery(
            scope.fingerprint,
            scope.activeCidr!,
            controller.signal,
          )
        : await startPassiveDiscovery(scope.fingerprint, controller.signal)
      if (controller.signal.aborted) return
      setSession(created)
      setHistory((items) =>
        [created, ...items.filter((s) => s.id !== created.id)].slice(0, 30),
      )
      setParams({ session: String(created.id) })
      setApproval(null)
      setQuery('')
      setStatus('')
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          `${getApiError(cause)} 실행이 시작됐을 수 있으니 이력을 먼저 확인하세요.`,
        )
        setRetry((n) => n + 1)
      }
    } finally {
      if (!controller.signal.aborted) setPosting(false)
    }
  }
  async function cancel() {
    if (!activeRun || posting) return
    const controller = new AbortController()
    request.current = controller
    setPosting(true)
    try {
      const result = await cancelDiscovery(activeRun.id, controller.signal)
      if (!controller.signal.aborted) {
        setSession(result)
        setParams({ session: String(result.id) })
        setRetry((n) => n + 1)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setPosting(false)
    }
  }
  function registeredId(candidate: DiscoveryCandidate) {
    return (
      devices.find((d) => d.ipAddress === candidate.ipAddress)?.id ??
      candidate.monitoredDeviceId
    )
  }
  return (
    <div className="discovery-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">NETWORK DISCOVERY</span>
          <h1>
            네트워크 탐색<span className="heading-dot">.</span>
          </h1>
          <p>
            개인 LAN의 관측 후보를 검토하고, 필요한 장비만 관제에 연결하세요.
          </p>
        </div>
        <span className="source-badge">IPv4 · 수동 실행</span>
      </div>
      <section
        className="panel discovery-scope"
        aria-labelledby="discovery-scope-title"
      >
        <div className="discovery-section-heading">
          <div>
            <span className="eyebrow">APPROVED LOCAL SCOPE</span>
            <h2 id="discovery-scope-title">현재 인터페이스와 탐색 범위</h2>
          </div>
          <button
            className="button secondary"
            onClick={() => setRetry((n) => n + 1)}
          >
            <Icon name="refresh" size={15} />
            범위·이력 새로고침
          </button>
        </div>
        <dl className="discovery-scope-grid">
          <div>
            <dt>기본 경로 인터페이스</dt>
            <dd>
              {scope?.network.interfaceName ?? '확인 중'}
              <small>{scope?.network.interfaceKind ?? 'UNKNOWN'}</small>
            </dd>
          </div>
          <div>
            <dt>이웃 캐시 조회 범위</dt>
            <dd>{scope?.passiveCidr ?? '확인 불가'}</dd>
          </div>
          <div>
            <dt>승인 가능한 ICMP 범위</dt>
            <dd>{scope?.activeCidr ?? '허용 범위 없음'}</dd>
          </div>
          <div>
            <dt>현재 PC / 게이트웨이</dt>
            <dd>
              {scope?.network.ipv4 ?? '확인 불가'}
              <small>{scope?.network.gateway ?? '확인 불가'}</small>
            </dd>
          </div>
        </dl>
        {scope?.blockedReason && (
          <div className="notice warning" role="status">
            {scope.blockedReason}
          </div>
        )}
        <div className="discovery-passive">
          <div>
            <strong>기본 탐색 · 이웃 캐시 조회</strong>
            <p>
              Windows에 이미 저장된 관측을 읽습니다. Ping을 보내지 않으며 캐시는
              현재 온라인 상태를 보장하지 않습니다.
            </p>
          </div>
          <button
            className="button primary"
            onClick={() => void start(false)}
            disabled={
              !scope?.passiveAllowed ||
              posting ||
              Boolean(activeRun) ||
              Boolean(error) ||
              cooldown(3000) > 0
            }
          >
            이웃 캐시 조회
          </button>
        </div>
        <details className="discovery-active-options">
          <summary>능동 ICMP 탐색 · 범위 승인 후 실행</summary>
          <p>
            선택된 사설망의 최대 /24 범위에서 실행 PC·네트워크·브로드캐스트
            주소를 제외합니다. 공인망·VPN·가상 어댑터·다른 서브넷·포트 스캔·SNMP
            요청은 탐색 대상에 포함하지 않습니다.
          </p>
          <label className="discovery-approval">
            <input
              type="checkbox"
              checked={Boolean(scope && approval === scope.fingerprint)}
              disabled={!scope?.activeAllowed || Boolean(activeRun) || posting}
              onChange={(e) =>
                setApproval(
                  e.target.checked && scope ? scope.fingerprint : null,
                )
              }
            />
            <span>
              <strong>{scope?.activeCidr ?? '범위 확인 필요'}</strong>는
              소유·관리 권한이 있는 개인 네트워크이며, 최대{' '}
              {scope?.targetCount ?? 0}개 주소에 ICMP 요청을 보내는 데
              동의합니다. 인터페이스·서브넷 변경 시 다시 승인합니다.
            </span>
          </label>
          <div className="discovery-active-action">
            <button
              className="button secondary"
              onClick={() => void start(true)}
              disabled={
                !scope?.activeAllowed ||
                approval !== scope.fingerprint ||
                posting ||
                Boolean(activeRun) ||
                Boolean(error) ||
                cooldown(options?.cooldownMs ?? 30000) > 0
              }
            >
              승인한 범위 탐색
            </button>
            <span>
              동시 최대 {options?.concurrency ?? 4}개 · 초당 최대{' '}
              {options?.requestsPerSecond ?? 4}회 ·{' '}
              {options ? options.probeTimeoutMs / 1000 : '—'}초/요청 · 전체 최대{' '}
              {options ? options.totalTimeoutMs / 1000 : '—'}초
              {cooldown(options?.cooldownMs ?? 30000) > 0
                ? ` · 재실행 대기 ${cooldown(options?.cooldownMs ?? 30000)}초`
                : ''}
            </span>
          </div>
        </details>
        <p className="discovery-caption">
          백엔드 Windows PC 기준 · 마지막 인터페이스 확인{' '}
          {scope ? formatDate(scope.network.checkedAt) : '조회 중'}
        </p>
      </section>
      {error && (
        <ErrorState message={error} onRetry={() => setRetry((n) => n + 1)} />
      )}
      {loading && <LoadingState />}
      {activeRun && (
        <div className="notice discovery-running" role="status">
          <span>
            탐색 #{activeRun.id}이 진행 중입니다. 화면 이동 후에도 서버의 승인된
            작업은 계속됩니다.
          </span>
          <button
            className="button secondary"
            disabled={posting || activeRun.state === 'CANCELLING'}
            onClick={() => void cancel()}
          >
            탐색 취소
          </button>
        </div>
      )}
      {detailError && (
        <div className="notice warning" role="alert">
          {detailError} 마지막 조회 결과를 유지합니다. 실행 요청은 자동
          재전송하지 않습니다.
        </div>
      )}
      <div className="discovery-workspace">
        <div className="discovery-main">
          {current ? (
            <section className="panel discovery-results" aria-label="탐색 결과">
              <div className="panel-heading">
                <div>
                  <span className="eyebrow">
                    SESSION #{current.id} ·{' '}
                    {current.mode === 'PASSIVE'
                      ? 'PASSIVE CACHE'
                      : 'APPROVED ICMP'}
                  </span>
                  <h2 aria-live="polite">
                    {discoveryStateLabel[current.state]}
                  </h2>
                </div>
                <span className="source-badge">
                  관측 {current.resultCount}건 · 자동 등록 없음
                </span>
              </div>
              <div className="discovery-progress">
                <progress
                  value={current.processedCount}
                  max={current.totalCount || 1}
                  aria-label="탐색 진행률"
                />
                <span>
                  {current.mode === 'ACTIVE'
                    ? `검사 처리 ${current.processedCount}/${current.totalCount} · ${discoveryProgress(current)}% · 미검사 ${current.totalCount - current.processedCount}`
                    : `캐시·기본 정보 ${current.resultCount}건`}
                </span>
                <p role="status">{current.message}</p>
                <small>
                  {formatDate(current.startedAt)} →{' '}
                  {current.completedAt
                    ? formatDate(current.completedAt)
                    : '진행 중'}
                </small>
              </div>
              {scope && current.fingerprint !== scope.fingerprint && (
                <div className="notice warning">
                  현재와 다른 네트워크의 과거 이력입니다. 새 탐색에는 현재
                  범위를 다시 승인해야 합니다.
                </div>
              )}
              <p className="discovery-caption">
                관측 행은 물리 장비 수와 다릅니다. 같은 IP의 다른 MAC/출처는
                별도 근거로 보존합니다. 미응답은 장비 부재를 확정하지 않습니다.
              </p>
              <div className="filter-bar">
                <label className="search-field">
                  <Icon name="search" size={16} />
                  <input
                    aria-label="발견 IP 검색"
                    placeholder="IP 주소 검색"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <select
                  aria-label="발견 응답 상태 필터"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">모든 응답 상태</option>
                  {Object.entries(discoveryResponseLabel).map(
                    ([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ),
                  )}
                </select>
                <span className="muted small">{rows.length}개 표시</span>
              </div>
              {!rows.length ? (
                <EmptyState
                  title={
                    isDiscoveryRunning(current)
                      ? '완료된 관측을 기다리고 있습니다'
                      : '조건에 맞는 관측이 없습니다'
                  }
                  description="캐시에 항목이 없어도 기본 경로와 로컬 인터페이스 정보는 별도 근거로 표시합니다."
                />
              ) : (
                <div className="table-scroll">
                  <table className="data-table discovery-table">
                    <thead>
                      <tr>
                        <th>장비 후보 · IP</th>
                        <th>MAC · 종류</th>
                        <th>발견 방식 · 상태</th>
                        <th>마지막 관측</th>
                        <th>관제 등록</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((candidate) => {
                        const existing = registeredId(candidate)
                        return (
                          <tr key={candidate.id}>
                            <td>
                              <button
                                className="discovery-candidate-name"
                                onClick={() => setInspectedId(candidate.id)}
                              >
                                {candidate.name ?? '종류 미확인 후보'}
                              </button>
                              <span className="mono">
                                {candidate.ipAddress}
                              </span>
                            </td>
                            <td>
                              <span className="mono">
                                {candidate.macAddress ?? '미확인'}
                              </span>
                              <small>{typeLabel[candidate.type]}</small>
                            </td>
                            <td>
                              <span>
                                {discoveryMethodLabel[candidate.method]}
                              </span>
                              <small
                                className={`discovery-response discovery-response-${candidate.responseStatus.toLowerCase()}`}
                              >
                                {
                                  discoveryResponseLabel[
                                    candidate.responseStatus
                                  ]
                                }
                              </small>
                              {candidate.neighborState && (
                                <small>
                                  Neighbor: {candidate.neighborState}
                                </small>
                              )}
                            </td>
                            <td
                              className="small"
                              title={
                                candidate.method === 'NEIGHBOR_CACHE'
                                  ? '캐시를 읽은 시각이며 실제 마지막 통신 시각은 알 수 없습니다.'
                                  : '해당 검사 또는 인터페이스 관측 시각'
                              }
                            >
                              {formatDate(candidate.lastObservedAt)}
                              <small>
                                {candidate.method === 'NEIGHBOR_CACHE'
                                  ? '캐시 조회 시각'
                                  : candidate.latencyMs === null
                                    ? '지연 미측정'
                                    : formatLatency(candidate.latencyMs)}
                              </small>
                            </td>
                            <td>
                              {existing ? (
                                <Link
                                  className="text-link"
                                  to={`/devices/${existing}`}
                                >
                                  동일 IP 등록됨 ↗
                                </Link>
                              ) : candidate.registrationState ===
                                'ARCHIVED_IP' ? (
                                <span className="muted small">
                                  보관된 IP · 등록 차단
                                </span>
                              ) : (
                                <button
                                  className="button secondary"
                                  onClick={() => setEditor(candidate)}
                                >
                                  관제 등록
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
            !loading && (
              <section className="panel">
                <EmptyState
                  title="아직 탐색 이력이 없습니다"
                  description="기본 이웃 캐시 조회부터 시작하세요. 장비는 자동으로 관제 등록되지 않습니다."
                />
              </section>
            )
          )}
          {inspected && (
            <section
              className="panel discovery-candidate-detail"
              aria-label="장비 후보 상세"
            >
              <div className="panel-heading">
                <h2>{inspected.ipAddress} · 관측 근거</h2>
                <button
                  className="icon-button"
                  aria-label="후보 상세 닫기"
                  onClick={() => setInspectedId(null)}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
              <p>{inspected.message}</p>
              <dl>
                <dt>출처</dt>
                <dd>
                  {discoveryMethodLabel[inspected.method]} · 인터페이스{' '}
                  {current?.interfaceName}
                </dd>
                <dt>발견 시각</dt>
                <dd>{formatDate(inspected.discoveredAt)}</dd>
                <dt>MAC</dt>
                <dd>
                  {inspected.macAddress ?? '확인되지 않아 생성하지 않았습니다.'}
                </dd>
                <dt>수집 오류</dt>
                <dd>{inspected.errorCode ?? '오류 기록 없음'}</dd>
              </dl>
              <p>
                동일 IP 등록 표시는 현재 IP 중복 여부이며 같은 물리 장비임을
                확인한 결과가 아닙니다. IP 재할당·MAC 변경 가능성을 검토하세요.
              </p>
            </section>
          )}
        </div>
        <aside className="panel discovery-history" aria-label="탐색 이력">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">LOCAL HISTORY</span>
              <h2>최근 탐색 이력</h2>
            </div>
          </div>
          <p>최근 30건 · 로컬 DB 저장</p>
          {!history.length ? (
            <EmptyState
              title="이력 없음"
              description="수동 실행 후 표시됩니다."
            />
          ) : (
            <ol>
              {history.map((item) => (
                <li key={item.id}>
                  <button
                    className={item.id === id ? 'active' : ''}
                    aria-pressed={item.id === id}
                    onClick={() => setParams({ session: String(item.id) })}
                  >
                    <strong>
                      #{item.id} ·{' '}
                      {item.mode === 'PASSIVE' ? '이웃 캐시' : '승인 ICMP'}
                    </strong>
                    <span>{discoveryStateLabel[item.state]}</span>
                    <time dateTime={item.startedAt}>
                      {formatDate(item.startedAt)}
                    </time>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
      {editor && (
        <DeviceForm
          device={null}
          initialValues={{
            name: editor.name ?? `장비 ${editor.ipAddress}`,
            ipAddress: editor.ipAddress,
            type: editor.type,
            collectionMode: 'PING',
            snmpEnabled: false,
          }}
          notice="탐색 후보는 현재 온라인 장비를 보장하지 않습니다. IP·소유 권한·장비 종류를 검토하세요. 등록 후 기존 Ping 수집기가 상태를 판단하며 SNMP 요청은 보내지 않습니다."
          onClose={() => setEditor(null)}
          onSave={async (values) => {
            await createDevice(values)
            await refresh()
            setRetry((n) => n + 1)
          }}
        />
      )}
    </div>
  )
}
