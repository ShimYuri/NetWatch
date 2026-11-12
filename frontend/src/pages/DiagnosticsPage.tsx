import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  getDiagnostic,
  getDiagnosticConfig,
  getDiagnostics,
  startDiagnostic,
} from '../api/diagnosticApi'
import { getApiError } from '../api/client'
import {
  checkTypes,
  type DiagnosticSession,
  type DiagnosticConfig,
  type CheckStatus,
} from '../types/diagnostics'
import {
  checkLabel,
  checkStatusLabel,
  diagnosticLabel,
  mergeDiagnostic,
} from '../utils/diagnostics'
import { formatDate, formatLatency } from '../utils/format'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/PageState'
import { Icon } from '../components/ui/Icon'
import '../components/diagnostics/diagnostics.css'

function ResultBadge({ status }: { status: CheckStatus }) {
  return (
    <span className={`diagnostic-badge diagnostic-${status.toLowerCase()}`}>
      <span aria-hidden="true">{{ PASS: '✓', FAIL: '!', UNKNOWN: '?', SKIPPED: '−' }[status]}</span>
      {checkStatusLabel[status]}
    </span>
  )
}

export default function DiagnosticsPage() {
  const [params, setParams] = useSearchParams()
  const selected = Number(params.get('session'))
  const selectedId = Number.isSafeInteger(selected) && selected > 0 ? selected : null
  const [config, setConfig] = useState<DiagnosticConfig | null>(null)
  const [history, setHistory] = useState<DiagnosticSession[]>([])
  const [session, setSession] = useState<DiagnosticSession | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [approved, setApproved] = useState(false)
  const [starting, setStarting] = useState(false)
  const [retry, setRetry] = useState(0)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const [options, rows] = await Promise.all([
          getDiagnosticConfig(controller.signal),
          getDiagnostics(controller.signal),
        ])
        if (controller.signal.aborted) return
        setConfig(options)
        setHistory(rows)
        setError(null)
      } catch (cause) {
        if (!controller.signal.aborted) setError(getApiError(cause))
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
          timer = setTimeout(() => void load(), 3000)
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
        const incoming = await getDiagnostic(id!, controller.signal)
        if (controller.signal.aborted) return
        setSession((current) => mergeDiagnostic(current, incoming))
        setDetailError(null)
        if (incoming.state === 'RUNNING') timer = setTimeout(() => void load(), 1500)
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
  const startController = useRef<AbortController | null>(null)
  useEffect(() => () => startController.current?.abort(), [])
  const current = session?.id === id ? session : null
  const running = history.some((s) => s.state === 'RUNNING') || current?.state === 'RUNNING'
  const cooldown =
    config && history[0]
      ? Math.max(0, Math.ceil((Date.parse(history[0].startedAt) + config.cooldownMs - now) / 1000))
      : 0
  async function start() {
    if (!approved || starting || running || !config) return
    const controller = new AbortController()
    startController.current = controller
    setStarting(true)
    setError(null)
    try {
      const created = await startDiagnostic(controller.signal)
      if (controller.signal.aborted) return
      setSession(created)
      setHistory((rows) => [created, ...rows.filter((s) => s.id !== created.id)].slice(0, 50))
      setParams({ session: String(created.id) })
      setApproved(false)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(`${getApiError(cause)} 요청이 시작되었을 수도 있으니 이력을 먼저 확인하세요.`)
        setRetry((n) => n + 1)
      }
    } finally {
      if (!controller.signal.aborted) setStarting(false)
    }
  }
  return (
    <div className="diagnostics-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">NETWORK DIAGNOSTICS</span>
          <h1>
            네트워크 진단<span className="heading-dot">.</span>
          </h1>
          <p>관측에서 점검까지, 연결 문제를 단계별로 살펴보세요.</p>
        </div>
        <span className="source-badge">실제 검사 · 수동 실행</span>
      </div>
      <section className="panel diagnostic-overview" aria-labelledby="diagnostic-scope">
        <div>
          <span className="eyebrow">SCOPE / BACKEND HOST</span>
          <h2 id="diagnostic-scope">NetWatch가 실행 중인 Windows PC</h2>
          <p>
            이 브라우저의 PC나 등록 장비 내부 설정을 검사하는 기능이 아닙니다. 네트워크 설정을
            변경하거나 대역을 스캔하지 않습니다.
          </p>
        </div>
        <div className="diagnostic-targets">
          <span>
            외부 TCP{' '}
            <strong>
              {config ? `${config.externalIp}:${config.externalPort}` : '설정 조회 중'}
            </strong>
          </span>
          <span>
            이름 해석 <strong>{config?.dnsName ?? '설정 조회 중'}</strong>
          </span>
          <span>
            최대 실행 <strong>{config ? `${config.totalTimeoutMs / 1000}초` : '—'}</strong>
          </span>
        </div>
        <label className="diagnostic-consent">
          <input
            type="checkbox"
            checked={approved}
            onChange={(e) => setApproved(e.target.checked)}
            disabled={starting || running}
          />
          <span>
            실행하면 표시된 외부 대상에 TCP 연결과 이름 해석
            {config?.externalIcmp ? '·ICMP 검사' : ''}을 시도하고, 로컬 인터페이스·주소·검사 결과를
            이력에 저장함을 확인했습니다.
          </span>
        </label>
        <div className="diagnostic-start">
          <button
            className="button primary"
            onClick={() => void start()}
            disabled={!approved || !config || starting || running || cooldown > 0}
          >
            <Icon name="pulse" size={17} />
            {starting
              ? '진단 요청 중'
              : running
                ? '진단 실행 중'
                : cooldown
                  ? `${cooldown}초 후 실행 가능`
                  : '진단 시작'}
          </button>
          <span>IPv4 지원 · VPN 분할 경로 및 DNS 캐시의 영향이 있을 수 있습니다.</span>
        </div>
      </section>
      {error && <ErrorState message={error} onRetry={() => setRetry((n) => n + 1)} />}
      {loading && <LoadingState />}
      <div className="diagnostic-workspace">
        <div className="diagnostic-main">
          {detailError && (
            <div className="notice warning" role="alert">
              {detailError} 마지막 조회 결과를 유지하며 다시 연결합니다. 진단을 중복 실행하지
              마세요.
            </div>
          )}
          {id !== null && !current && !detailError && <LoadingState />}
          {current ? (
            <>
              <section
                className="panel diagnostic-progress"
                aria-label="진단 진행 상태"
                aria-busy={current.state === 'RUNNING'}
              >
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">SESSION #{current.id}</span>
                    <h2>{diagnosticLabel(current)}</h2>
                  </div>
                  <span className="source-badge">백엔드 호스트</span>
                </div>
                <p className="diagnostic-summary-text" role="status" aria-live="polite">
                  {current.summary}{' '}
                  {current.currentCheck ? `현재 ${checkLabel[current.currentCheck]} 검사 중` : ''}
                </p>
                <ol className="diagnostic-steps">
                  {checkTypes.map((type, index) => {
                    const check = current.checks.find((c) => c.checkType === type)
                    const active = current.currentCheck === type
                    return (
                      <li
                        key={type}
                        className={active ? 'active' : ''}
                        aria-current={active ? 'step' : undefined}
                      >
                        <span className="step-number">{index + 1}</span>
                        <div>
                          <strong>{checkLabel[type]}</strong>
                          {check ? (
                            <ResultBadge status={check.status} />
                          ) : (
                            <span>{active ? '검사 중…' : '대기 중'}</span>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ol>
                <div className="diagnostic-times">
                  <span>시작 {formatDate(current.startedAt)}</span>
                  <span>
                    완료 {current.completedAt ? formatDate(current.completedAt) : '진행 중'}
                  </span>
                  <span>결과는 해당 시각의 관측입니다.</span>
                </div>
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">OBSERVED RESULTS</span>
                    <h2>실제 검사 결과</h2>
                  </div>
                  <span className="source-badge">측정 사실</span>
                </div>
                {!current.checks.length ? (
                  <EmptyState
                    title="첫 번째 검사를 진행 중입니다"
                    description="완료된 검사부터 순서대로 표시됩니다."
                  />
                ) : (
                  <div className="diagnostic-results">
                    {current.checks.map((check) => (
                      <article className="diagnostic-result" key={check.checkType}>
                        <div className="diagnostic-result-heading">
                          <h3>{checkLabel[check.checkType]}</h3>
                          <ResultBadge status={check.status} />
                          <span className="mono">
                            {check.latencyMs === null
                              ? '응답 시간 측정 없음'
                              : formatLatency(check.latencyMs)}
                          </span>
                        </div>
                        <p>{check.message}</p>
                        <div className="diagnostic-result-meta">
                          <code>{check.target}</code>
                          <time dateTime={check.completedAt}>{formatDate(check.completedAt)}</time>
                          {check.errorCode && <code>{check.errorCode}</code>}
                        </div>
                        <details>
                          <summary>검사 상세와 제한 사항</summary>
                          <p>{check.details || '추가 상세 없음'}</p>
                          <small>
                            검사 시작 {formatDate(check.startedAt)} · 완료{' '}
                            {formatDate(check.completedAt)}
                          </small>
                        </details>
                      </article>
                    ))}
                  </div>
                )}
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <div>
                    <span className="eyebrow">EVIDENCE → NEXT ACTION</span>
                    <h2>원인 후보와 권장 점검</h2>
                  </div>
                  <span className="source-badge">규칙 기반 분석</span>
                </div>
                <p className="diagnostic-disclaimer">
                  검사 결과로 추정한 점검 순서입니다. 특정 장비나 ISP의 고장을 확정하지 않습니다.
                </p>
                {!current.findings.length ? (
                  <EmptyState
                    title="검사 완료 후 분석합니다"
                    description="결과가 부족하면 추가 확인이 필요한 상태로 표시합니다."
                  />
                ) : (
                  <div className="diagnostic-findings">
                    {current.findings.map((finding, index) => (
                      <article key={`${finding.category}-${index}`}>
                        <span className="eyebrow">{finding.category}</span>
                        <h3>{finding.description}</h3>
                        <dl>
                          <dt>근거</dt>
                          <dd>{finding.evidence}</dd>
                          <dt>권장 점검</dt>
                          <dd>{finding.recommendation}</dd>
                        </dl>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </>
          ) : (
            id === null &&
            !loading && (
              <section className="panel">
                <EmptyState
                  title="아직 진단 이력이 없습니다"
                  description="검사 범위를 확인하고 진단을 시작하세요. 기존 주기적 관제는 계속 동작합니다."
                />
              </section>
            )
          )}
        </div>
        <aside className="panel diagnostic-history" aria-label="진단 이력">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">LOCAL HISTORY</span>
              <h2>최근 진단 이력</h2>
            </div>
            <button
              className="icon-button"
              aria-label="진단 이력 새로고침"
              onClick={() => setRetry((n) => n + 1)}
            >
              <Icon name="refresh" size={16} />
            </button>
          </div>
          <p>최근 50건 · 이력은 로컬 DB에 보관됩니다.</p>
          {!history.length ? (
            <EmptyState title="이력 없음" description="진단 실행 후 표시됩니다." />
          ) : (
            <ol>
              {history.map((item) => (
                <li key={item.id}>
                  <button
                    className={item.id === id ? 'active' : ''}
                    onClick={() => setParams({ session: String(item.id) })}
                    aria-pressed={item.id === id}
                  >
                    <span>
                      #{item.id} <strong>{diagnosticLabel(item)}</strong>
                    </span>
                    <time dateTime={item.startedAt}>{formatDate(item.startedAt)}</time>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  )
}
