import { useEffect, useRef, useState } from 'react'
import { useConnected } from '../../context/ConnectedContext'
import { setObservationPolicy } from '../../api/connectedApi'
import { getApiError } from '../../api/client'
import { formatDate } from '../../utils/format'
const policyStatusLabels = {
  NOT_APPROVED: '개인 LAN 확인 필요',
  SUSPENDED: '네트워크 변경 · 재확인 필요',
  ERROR: '최근 수동형 조회 확인 필요',
  READY: '백엔드 주기 관측 사용 중',
}
export function AutomaticObservation() {
  const { snapshot, refresh } = useConnected()
  const policy = snapshot?.automaticObservation
  const [approval, setApproval] = useState<string | null>(null)
  const [draftInterval, setDraftInterval] = useState<number | null>(null)
  const selectedInterval = draftInterval ?? policy?.intervalSeconds ?? 120
  const intervalOptions = [...new Set([30, 60, 120, 300, 600, 900, selectedInterval])].sort(
    (a, b) => a - b,
  )
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => requestRef.current?.abort(), [])
  async function handlePolicyChange(enable: boolean) {
    if (!policy || isSaving || (enable && approval !== policy.currentFingerprint)) return
    const controller = new AbortController()
    requestRef.current = controller
    setIsSaving(true)
    try {
      await setObservationPolicy(
        enable ? policy.currentFingerprint : null,
        selectedInterval,
        controller.signal,
      )
      if (!controller.signal.aborted) {
        setError(null)
        setApproval(null)
        setDraftInterval(null)
        await refresh()
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(getApiError(cause))
    } finally {
      if (!controller.signal.aborted) setIsSaving(false)
    }
  }
  return (
    <section className="panel observation-automatic" aria-label="주기적 수동형 관측">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">PASSIVE OBSERVATION · BACKEND</span>
          <h2>브라우저 없이도 관측 기록 보존</h2>
        </div>
        <span className="source-badge">
          {policy ? policyStatusLabels[policy.status] : '설정 조회 중'}
        </span>
      </div>
      <div className="connected-discovery-body">
        <p>
          개인 LAN으로 확인한 범위에서 {policy ? policy.intervalSeconds / 60 : 2}분 간격으로 기존
          Windows Neighbor 캐시를 읽습니다. 백엔드가 실행 중이면 브라우저를 닫아도 계속되며, 능동
          Ping 탐색은 자동 실행하지 않습니다.
        </p>
        {policy && (
          <>
            <dl className="connected-network">
              <div>
                <dt>현재 범위</dt>
                <dd>{policy.currentCidr ?? '확인 불가'}</dd>
              </div>
              <div>
                <dt>마지막 자동 관측</dt>
                <dd>{formatDate(policy.lastSuccessAt)}</dd>
              </div>
              <div>
                <dt>최근 시도</dt>
                <dd>{formatDate(policy.lastAttemptAt)}</dd>
              </div>
            </dl>
            <label className="connected-check">
              <input
                type="checkbox"
                aria-label="개인 LAN 자동 관측 허용"
                checked={approval === policy.currentFingerprint}
                disabled={isSaving || !policy.scopeAllowed}
                onChange={(e) => setApproval(e.target.checked ? policy.currentFingerprint : null)}
              />
              <span>
                {policy.currentCidr ?? '현재 범위'}는 내가 관리하는 개인 LAN이며 건물 공용망이
                아님을 확인합니다. 네트워크 변경 시 다시 확인합니다.
              </span>
            </label>
            <label className="connected-interval">
              관측 주기{' '}
              <select
                aria-label="자동 관측 주기"
                value={selectedInterval}
                disabled={isSaving}
                onChange={(e) => setDraftInterval(Number(e.target.value))}
              >
                {intervalOptions.map((seconds) => (
                  <option key={seconds} value={seconds}>
                    {seconds % 60 === 0 ? `${seconds / 60}분` : `${seconds}초`}
                  </option>
                ))}
              </select>
              <small>기본 2분 · 개인 LAN 확인 후 아래 버튼으로 저장합니다.</small>
            </label>
            <div className="connected-toolbar">
              <button
                className="button primary"
                disabled={
                  isSaving || !policy.scopeAllowed || approval !== policy.currentFingerprint
                }
                onClick={() => void handlePolicyChange(true)}
              >
                {policy.enabled ? '자동 관측 설정 저장' : '이 개인 LAN에서 자동 관측 켜기'}
              </button>
              <button
                className="button secondary"
                disabled={isSaving || !policy.enabled}
                onClick={() => void handlePolicyChange(false)}
              >
                자동 관측 중지
              </button>
            </div>
            {!policy.scopeAllowed && (
              <p className="connected-hint">
                확인된 Ethernet/Wi-Fi의 사설 /24~ /30 범위만 자동 관측합니다. 공인망·VPN·가상
                어댑터·넓은 공용망은 허용하지 않습니다.
              </p>
            )}
            {policy.lastError && (
              <div className="notice warning">
                최근 조회 결과: {policy.lastError}. 기존 이력을 연결 해제로 바꾸지 않습니다.
              </div>
            )}
          </>
        )}
        {error && (
          <div className="notice warning" role="alert">
            {error}
          </div>
        )}
        <p className="connected-hint">
          Neighbor 캐시에 나타나지 않는 장비는 누락될 수 있습니다. 반복되는 동일 상태는 하나의 관측
          구간에 횟수와 최근 시각을 누적합니다.
        </p>
      </div>
    </section>
  )
}
