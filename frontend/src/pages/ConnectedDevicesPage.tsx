import { useMemo, useRef, useState } from 'react'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useMonitoring } from '../context/MonitoringContext'
import type { ConnectedDevice } from '../types/connected'
import type { ObservationTab } from '../utils/connected'
import { filterObservationTab, observationTabs } from '../utils/connected'
import { AutomaticObservation } from '../components/connected/AutomaticObservation'
import { ObservationDeletion } from '../components/connected/ObservationDeletion'
import { useConnected } from '../context/ConnectedContext'
import { importConnected } from '../api/connectedApi'
import { getApiError } from '../api/client'
import {
  connectedName,
  connectedStatusLabel,
  connectionLabel,
  filterConnected,
} from '../utils/connected'
import { discoveryMethodLabel } from '../utils/discovery'
import { formatDate, typeLabel } from '../utils/format'
import { DiscoveryActions } from '../components/connected/DiscoveryActions'
import { ConnectedDetail } from '../components/connected/ConnectedDetail'
import { EmptyState, ErrorState, LoadingState } from '../components/ui/PageState'
import { Icon } from '../components/ui/Icon'
import '../components/connected/connected.css'

export default function ConnectedDevicesPage() {
  const { snapshot, error, loading, refresh } = useConnected()
  const { now } = useMonitoring()
  const [params, setParams] = useSearchParams()
  const rawId = Number(params.get('candidate'))
  const selectedId = Number.isSafeInteger(rawId) && rawId > 0 ? rawId : null
  const setSelectedId = (id: number | null) => setParams(id ? { candidate: String(id) } : {})
  const [tab, setTab] = useState<ObservationTab>('all')
  const [deleting, setDeleting] = useState<ConnectedDevice | 'all' | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [confirmed, setConfirmed] = useState('')
  const [currentOnly, setCurrentOnly] = useState(false)
  const [posting, setPosting] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importMessage, setImportMessage] = useState('')
  const [nextBefore, setNextBefore] = useState<number | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const rows = useMemo(
    () =>
      filterObservationTab(
        filterConnected(snapshot?.devices ?? [], query, status, confirmed, currentOnly),
        tab,
        now,
      ),
    [snapshot, query, status, confirmed, currentOnly, tab, now],
  )
  async function sync(older: boolean) {
    if (posting) return
    const controller = new AbortController()
    request.current = controller
    setPosting(true)
    try {
      const result = await importConnected(
        controller.signal,
        older && nextBefore ? nextBefore : undefined,
      )
      if (!controller.signal.aborted) {
        setNextBefore(result.nextBefore)
        setImportMessage(
          `기존 탐색 ${result.sessions}개 이력을 가져왔습니다. 네트워크 검사는 실행하지 않았습니다.`,
        )
        setImportError(null)
        await refresh()
      }
    } catch (cause) {
      if (!controller.signal.aborted) setImportError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setPosting(false)
    }
  }
  return (
    <div className="connected-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">LOCAL NETWORK · OBSERVED DEVICES</span>
          <h1>
            Connected Devices<span className="heading-dot">.</span>
          </h1>
          <p>내 네트워크에서 발견한 후보와 이름, 확인 이력을 관리하세요.</p>
        </div>
        <span className="source-badge">LOCAL ONLY</span>
      </div>
      <div className="notice connected-scope-note">
        <strong>공유기 접속 명단이 아닌 로컬 관측 목록입니다.</strong> Neighbor 캐시는 전체 장비를
        포함하지 않습니다. Ping 미응답은 연결 해제가 아니며 유선·Wi-Fi 방식은 자동 확정하지
        않습니다.
      </div>
      <section className="connected-summary-grid" aria-label="발견 장비 현황">
        {[
          ['발견된 후보', snapshot?.summary.discovered, '현재 LAN · 관제 장비 수와 별도'],
          ['최근 응답', snapshot?.summary.responding, '2분 이내 IP 통신 응답'],
          ['최근 관측', snapshot?.summary.observed, '15분 이내 캐시·관측'],
          ['새 장비 후보', snapshot?.summary.newCandidates, '24시간 이내 · 사용자 미확인'],
        ].map(([label, value, note]) => (
          <article key={String(label)} className="summary-card">
            <span>{label}</span>
            <strong>
              {value ?? '—'}
              <small>개</small>
            </strong>
            <p>{note}</p>
          </article>
        ))}
        <article className="summary-card connected-last-scan">
          <span>마지막 탐색</span>
          <strong>{formatDate(snapshot?.lastScanAt)}</strong>
          <p>{snapshot?.networkCidr ?? '현재 LAN 확인 불가'}</p>
        </article>
      </section>
      <AutomaticObservation />
      <DiscoveryActions />
      <div className="connected-list-heading">
        <div>
          <h2>
            발견 장비 목록 <span className="count-badge">{rows.length}</span>
          </h2>
          <p>MAC·IP가 바뀌면 다른 후보로 남을 수 있습니다. 제조사·기기 종류를 추측하지 않습니다.</p>
        </div>
        <div className="connected-toolbar">
          <button className="button secondary" onClick={() => void refresh()}>
            저장 현황 새로고침
          </button>
        </div>
      </div>
      <details className="observation-tools">
        <summary>이전 Discovery 이력 통합 · 기록 관리</summary>
        <p>
          관측 기록은 이미 누적 저장됩니다. 아래 가져오기는 자동 관측이 아니라 과거 Discovery 원본을
          통합하는 도구입니다.
        </p>
        <div className="connected-toolbar">
          <button className="button secondary" disabled={posting} onClick={() => void sync(false)}>
            탐색 이력 가져오기
          </button>
          {nextBefore && (
            <button className="button secondary" disabled={posting} onClick={() => void sync(true)}>
              더 이전 이력 가져오기
            </button>
          )}
          <button className="button danger" onClick={() => setDeleting('all')}>
            전체 관측 이력 초기화…
          </button>
        </div>
      </details>
      {importMessage && (
        <p className="connected-hint" role="status">
          {importMessage}
        </p>
      )}
      {(error || importError) && (
        <ErrorState message={importError ?? error!} onRetry={() => void refresh()} />
      )}
      {loading && <LoadingState />}
      {snapshot && !snapshot.scopeAvailable && (
        <div className="notice warning">
          현재 개인 LAN을 확인할 수 없습니다. 저장된 관측을 연결 해제로 바꾸지 않습니다. 이전
          네트워크 포함 옵션으로 이력을 확인하세요.
        </div>
      )}
      {snapshot?.truncated && (
        <div className="notice">
          전체 {snapshot.totalStored}개 중 최근 관측 1,000개를 표시합니다. 상세 이력은 최근
          100건입니다.
        </div>
      )}
      <div className={`connected-workspace ${selectedId ? 'has-detail' : ''}`}>
        <section className="panel connected-list" aria-label="발견 장비 목록">
          <div className="tabs observation-tabs" role="tablist" aria-label="관측 이력 탭">
            {Object.entries(observationTabs).map(([value, label]) => (
              <button
                key={value}
                role="tab"
                aria-selected={tab === value}
                className={tab === value ? 'selected' : ''}
                onClick={() => setTab(value as ObservationTab)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="connected-filters">
            <label className="connected-search">
              <Icon name="search" size={16} />
              <input
                aria-label="발견 장비 검색"
                placeholder="이름, IP, MAC, 메모 검색"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              aria-label="관측 상태 필터"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">모든 관측 상태</option>
              {Object.entries(connectedStatusLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="사용자 확인 필터"
              value={confirmed}
              onChange={(e) => setConfirmed(e.target.value)}
            >
              <option value="">모든 확인 상태</option>
              <option value="yes">사용자 확인 기기</option>
              <option value="no">미확인 후보</option>
            </select>
            <label className="connected-check">
              <input
                type="checkbox"
                checked={currentOnly}
                onChange={(e) => setCurrentOnly(e.target.checked)}
              />
              <span>현재 네트워크만</span>
            </label>
          </div>
          {!rows.length ? (
            <EmptyState
              title="표시할 발견 장비가 없습니다"
              description="이웃 캐시를 새로고침하거나 기존 탐색 이력을 가져오세요. 자동 능동 탐색은 하지 않습니다."
            />
          ) : (
            <div className="connected-table-scroll">
              <table className="connected-table">
                <thead>
                  <tr>
                    <th>장비</th>
                    <th>IP / MAC</th>
                    <th>발견 방법</th>
                    <th>관측 상태</th>
                    <th>최초 / 마지막 관측</th>
                    <th>관측 횟수</th>
                    <th>관제</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className={selectedId === r.id ? 'selected' : ''}>
                      <td>
                        <button
                          className="connected-device-button"
                          onClick={() => setSelectedId(r.id)}
                          aria-label={`${r.ipAddress} 장비 상세 열기`}
                        >
                          <span className="device-icon">
                            <Icon
                              name={
                                r.deviceType === 'COMPUTER'
                                  ? 'computer'
                                  : r.deviceType === 'SERVER'
                                    ? 'server'
                                    : 'network'
                              }
                              size={20}
                            />
                          </span>
                          <span>
                            <strong>{connectedName(r)}</strong>
                            <small>
                              {typeLabel[r.deviceType]}
                              {r.typeSource === 'USER' && ' · 사용자 지정'}
                              {r.confirmed && ' · 사용자 확인'}
                            </small>
                            <small>
                              {connectionLabel[r.connectionType]}
                              {r.connectionSource === 'USER' && ' · 사용자 지정'}
                            </small>
                          </span>
                        </button>
                      </td>
                      <td className="mono">
                        {r.ipAddress}
                        <small>{r.macAddress ?? 'MAC 알 수 없음'}</small>
                      </td>
                      <td>
                        {discoveryMethodLabel[r.discoveryMethod]}
                        <small>
                          {r.responseSource === 'PING_MONITORING'
                            ? '기존 Ping 관측 병행'
                            : 'Discovery 공유'}
                        </small>
                      </td>
                      <td>
                        <span className={`connected-status ${r.status.toLowerCase()}`}>
                          {connectedStatusLabel[r.status]}
                        </span>
                      </td>
                      <td>
                        <small>최초 {formatDate(r.firstSeenAt)}</small>
                        <time dateTime={r.lastSeenAt}>{formatDate(r.lastSeenAt)}</time>
                        <small>응답 {formatDate(r.lastRespondedAt)}</small>
                      </td>
                      <td>{r.discoveryCount}회</td>
                      <td>{r.monitoredDeviceId ? '같은 IP 관제 있음' : '미등록'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        {selectedId && (
          <ConnectedDetail
            key={selectedId}
            id={selectedId}
            onClose={() => setSelectedId(null)}
            onDelete={setDeleting}
          />
        )}
      </div>
      {deleting && (
        <ObservationDeletion
          device={deleting === 'all' ? undefined : deleting}
          onClose={() => setDeleting(null)}
          onDeleted={async () => {
            setSelectedId(null)
            await refresh()
          }}
        />
      )}
      <section className="panel connected-new-events" aria-label="새 장비 후보 알림">
        <div className="panel-heading">
          <div>
            <span className="eyebrow">NEW CANDIDATES · NOT CONNECTION ALERTS</span>
            <h2>새 장비 후보 발견</h2>
          </div>
          <small>현재 LAN · 최근 50건</small>
        </div>
        {snapshot?.events.length ? (
          <ul>
            {snapshot.events.map((e) => (
              <li key={e.id}>
                <Icon name="bell" size={16} />
                <button className="text-link" onClick={() => setSelectedId(e.candidateId)}>
                  {e.message}
                </button>
                <time>{formatDate(e.createdAt)}</time>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="새 후보 알림이 없습니다"
            description="동일한 후보의 반복 관측은 새 알림을 만들지 않습니다."
          />
        )}
      </section>
    </div>
  )
}
