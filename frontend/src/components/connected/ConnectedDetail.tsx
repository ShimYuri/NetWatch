import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getConnectedDetail, registerConnected, updateConnected } from '../../api/connectedApi'
import { getApiError } from '../../api/client'
import { useConnected } from '../../context/ConnectedContext'
import { useMonitoring } from '../../context/MonitoringContext'
import type {
  ConnectedDetail as Detail,
  ConnectedDevice,
  ConnectedUpdate,
  ConnectionType,
} from '../../types/connected'
import type { DeviceType } from '../../types/device'
import { connectedName, connectedStatusLabel } from '../../utils/connected'
import { discoveryMethodLabel, discoveryResponseLabel } from '../../utils/discovery'
import { formatDate, typeLabel } from '../../utils/format'
import { ErrorState, LoadingState } from '../ui/PageState'
import { Icon } from '../ui/Icon'

export function ConnectedDetail({
  id,
  onClose,
  onDelete,
}: {
  id: number
  onClose: () => void
  onDelete: (device: ConnectedDevice) => void
}) {
  const { snapshot, refresh } = useConnected()
  const [detail, setDetail] = useState<Detail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const generatedAt = snapshot?.generatedAt
  useEffect(() => {
    const controller = new AbortController()
    void getConnectedDetail(id, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) {
          setDetail(next)
          setError(null)
        }
      })
      .catch((cause) => {
        if (!controller.signal.aborted) setError(getApiError(cause))
      })
    return () => controller.abort()
  }, [id, generatedAt, retry])
  return (
    <aside className="panel connected-detail" aria-label="발견 장비 상세">
      <div className="panel-heading">
        <h2>장비 상세정보</h2>
        <button className="icon-button" aria-label="상세 패널 닫기" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {error && <ErrorState message={error} onRetry={() => setRetry((n) => n + 1)} />}
      {!detail ? (
        !error && <LoadingState />
      ) : (
        <div className="connected-detail-body">
          <h3>{connectedName(detail.device)}</h3>
          <span className={`connected-status ${detail.device.status.toLowerCase()}`}>
            {connectedStatusLabel[detail.device.status]}
          </span>
          <dl className="connected-facts">
            {[
              ['IP 주소', detail.device.ipAddress],
              ['MAC 주소', detail.device.macAddress ?? '알 수 없음'],
              ['호스트명', detail.device.hostname ?? '알 수 없음'],
              ['제조사', '알 수 없음'],
              ['최초 관측', formatDate(detail.device.firstSeenAt)],
              ['마지막 관측', formatDate(detail.device.lastSeenAt)],
              ['마지막 응답', formatDate(detail.device.lastRespondedAt)],
              ['마지막 응답 검사', formatDate(detail.device.lastCheckedAt)],
              ['누적 관측 횟수', `${detail.device.discoveryCount}회 · 유효 관측 기준`],
              ['확인 방법', discoveryMethodLabel[detail.device.discoveryMethod]],
              ['Ping 검사', discoveryResponseLabel[detail.device.pingStatus]],
              [
                '관제 연결',
                detail.device.monitoredDeviceId
                  ? '같은 IP의 관제 대상 · 기기 동일성 미확정'
                  : '관제 미등록',
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="connected-hint">
            응답은 IP 통신 확인입니다. 유선·Wi-Fi 방식이나 동일 기기를 확정하지 않습니다. 연결
            방식과 유형은 사용자 지정 정보로 표시됩니다.
          </p>
          {detail.possibleRelatedIds.length > 0 && (
            <div className="notice warning">
              IP 또는 MAC이 겹치는 다른 후보{' '}
              {detail.possibleRelatedIds.map((n) => `#${n}`).join(', ')} · DHCP·비공개 MAC일 수 있어
              자동 병합하지 않았습니다.
            </div>
          )}
          <ConnectedEditor
            key={id}
            detail={detail}
            onSaved={async (next) => {
              setDetail(next)
              await refresh()
            }}
          />
          <button className="button danger" onClick={() => onDelete(detail.device)}>
            이 장비의 관측 기록 삭제
          </button>
          <h3 className="connected-history-title">관측 당시 주소 이력</h3>
          <ol className="connected-history">
            {detail.addressHistory.map((a, i) => (
              <li key={i}>
                <strong>
                  {a.ipAddress} · {a.macAddress ?? 'MAC 알 수 없음'}
                </strong>
                <span>
                  {formatDate(a.firstSeenAt)} ~ {formatDate(a.lastSeenAt)}
                </span>
                <small>
                  {a.observations}회 기록 · 다른 후보를 같은 기기로 병합한 이력이 아닙니다.
                </small>
              </li>
            ))}
          </ol>
          <h3 className="connected-history-title">
            발견 이력 <small>최근 100구간</small>
          </h3>
          <ol className="connected-history">
            {detail.history.map((h) => (
              <li key={h.id}>
                <strong>
                  {discoveryMethodLabel[h.method]} · {discoveryResponseLabel[h.responseStatus]}
                </strong>
                <span>
                  {formatDate(h.observedAt)} ~ {formatDate(h.lastObservedAt)} · {h.occurrences}회
                </span>
                <small>
                  {h.ipAddress} · {h.macAddress ?? 'MAC 알 수 없음'}
                  {h.neighborState && ` · 캐시 ${h.neighborState}`}
                </small>
                {h.sessionId ? (
                  <Link to={`/discovery?session=${h.sessionId}`}>탐색 #{h.sessionId} ↗</Link>
                ) : (
                  <small>백엔드 자동 수동형 관측 · 중복 상태 누적</small>
                )}
                {h.errorCode && <small>{h.errorCode}</small>}
              </li>
            ))}
          </ol>
        </div>
      )}
    </aside>
  )
}

function ConnectedEditor({
  detail,
  onSaved,
}: {
  detail: Detail
  onSaved: (next: Detail) => Promise<void>
}) {
  const c = detail.device
  const { refresh } = useMonitoring()
  const { refresh: refreshConnected } = useConnected()
  const [values, setValues] = useState<ConnectedUpdate>(() => ({
    version: c.version,
    userName: c.userName ?? '',
    deviceType: c.typeSource === 'USER' ? c.deviceType : 'UNKNOWN',
    connectionType: c.connectionType,
    notes: c.notes,
    confirmed: c.confirmed,
  }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [approved, setApproved] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  async function action(register: boolean) {
    if (busy || (register && !approved)) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      if (register) {
        await registerConnected(c.id, c.version, controller.signal)
        await refresh()
        await refreshConnected()
        setApproved(false)
      } else {
        const next = await updateConnected(c.id, values, controller.signal)
        if (!controller.signal.aborted) {
          setValues((v) => ({ ...v, version: next.device.version }))
          await onSaved(next)
        }
      }
      if (!controller.signal.aborted) setError(null)
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return (
    <>
      <form
        className="connected-editor"
        onSubmit={(e) => {
          e.preventDefault()
          void action(false)
        }}
      >
        <fieldset disabled={busy}>
          <legend>내가 지정한 정보</legend>
          <label>
            사용자 지정 이름
            <input
              aria-label="사용자 지정 이름"
              maxLength={100}
              value={values.userName}
              onChange={(e) => setValues((v) => ({ ...v, userName: e.target.value }))}
              placeholder="예: 내 노트북"
            />
          </label>
          <label>
            장비 유형 · 사용자 지정
            <select
              aria-label="사용자 지정 장비 유형"
              value={values.deviceType}
              onChange={(e) =>
                setValues((v) => ({ ...v, deviceType: e.target.value as DeviceType }))
              }
            >
              {Object.entries(typeLabel).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            연결 방식 · 사용자 지정
            <select
              aria-label="사용자 지정 연결 방식"
              value={values.connectionType}
              onChange={(e) =>
                setValues((v) => ({ ...v, connectionType: e.target.value as ConnectionType }))
              }
            >
              <option value="UNKNOWN">알 수 없음</option>
              <option value="WIRED">유선</option>
              <option value="WIRELESS">무선</option>
              <option value="OTHER">기타</option>
            </select>
          </label>
          <label>
            연결 방식·장비 메모
            <textarea
              aria-label="장비 메모"
              maxLength={1000}
              rows={3}
              value={values.notes}
              onChange={(e) => setValues((v) => ({ ...v, notes: e.target.value }))}
            />
          </label>
          <label className="connected-check">
            <input
              type="checkbox"
              aria-label="사용자 확인 기기"
              checked={values.confirmed}
              onChange={(e) => setValues((v) => ({ ...v, confirmed: e.target.checked }))}
            />
            <span>사용자 확인 기기로 표시 · 신원 인증을 의미하지 않습니다.</span>
          </label>
          {values.version !== c.version && (
            <div className="notice">
              새 관측 또는 수정이 있습니다. 저장 충돌 시 최신 정보로 다시 불러오세요.
              <button
                type="button"
                className="text-link"
                onClick={() =>
                  setValues({
                    version: c.version,
                    userName: c.userName ?? '',
                    deviceType: c.typeSource === 'USER' ? c.deviceType : 'UNKNOWN',
                    connectionType: c.connectionType,
                    notes: c.notes,
                    confirmed: c.confirmed,
                  })
                }
              >
                최신 정보 불러오기
              </button>
            </div>
          )}
          <button type="submit" className="button primary">
            {busy ? '처리 중…' : '사용자 정보 저장'}
          </button>
        </fieldset>
      </form>
      {error && (
        <div className="notice warning" role="alert">
          {error}
        </div>
      )}
      {c.monitoredDeviceId ? (
        <Link className="button secondary" to={`/devices/${c.monitoredDeviceId}`}>
          같은 IP의 관제 상세 열기 ↗
        </Link>
      ) : (
        <div className="connected-register">
          <label className="connected-check">
            <input
              type="checkbox"
              aria-label="Ping 관제 등록 승인"
              checked={approved}
              disabled={!c.currentNetwork || c.status === 'LOCAL' || busy}
              onChange={(e) => setApproved(e.target.checked)}
            />
            <span>관리 권한이 있는 이 IP를 기존 Ping 관제에 등록하고 주기 검사를 승인합니다.</span>
          </label>
          <button
            className="button secondary"
            disabled={!approved || busy || !c.currentNetwork || c.status === 'LOCAL'}
            onClick={() => void action(true)}
          >
            Ping 관제 대상으로 등록
          </button>
        </div>
      )}
    </>
  )
}
