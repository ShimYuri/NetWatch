import { useEffect, useId, useRef, useState } from 'react'
import type { ConnectedDevice, DeletionPreview } from '../../types/connected'
import {
  deleteObservationRecord,
  getDeletionPreview,
  resetObservationHistory,
} from '../../api/connectedApi'
import { getApiError } from '../../api/client'
import { connectedName } from '../../utils/connected'
export function ObservationDeletion({
  device,
  onClose,
  onDeleted,
}: {
  device?: ConnectedDevice
  onClose: () => void
  onDeleted: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [preview, setPreview] = useState<DeletionPreview | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [phrase, setPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const el = dialog.current
    el?.showModal()
    if (!device)
      void getDeletionPreview(controller.signal)
        .then((p) => {
          if (!controller.signal.aborted) setPreview(p)
        })
        .catch((cause) => {
          if (!controller.signal.aborted) setError(getApiError(cause))
        })
    return () => {
      controller.abort()
      request.current?.abort()
      el?.close()
    }
  }, [device])
  const allowed = confirmed && (device || (preview && phrase === '전체 관측 기록 초기화'))
  async function remove() {
    if (!allowed || busy) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    try {
      if (device) await deleteObservationRecord(device.id, device.version, controller.signal)
      else await resetObservationHistory(preview!.revision, phrase, controller.signal)
      if (!controller.signal.aborted) {
        await onDeleted()
        onClose()
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(getApiError(cause))
        setBusy(false)
      }
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal compact"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) onClose()
      }}
    >
      <h2 id={titleId}>{device ? '이 장비의 관측 기록 삭제' : '전체 관측 이력 초기화'}</h2>
      <p>
        {device
          ? `${connectedName(device)} · ${device.ipAddress}의 후보·이름·관측·후보 알림을 삭제합니다.`
          : `후보 ${preview?.candidates ?? '—'}개 · 관측 구간 ${preview?.observationRows ?? '—'}개 · 알림 ${preview?.events ?? '—'}개를 삭제하고 자동 관측을 중지합니다.`}
      </p>
      <p>
        기존 Device·Ping·트래픽·Discovery 원본은 보존합니다. 삭제한 과거 관측은 다시 가져오지 않으며
        이후 새 관측이 있으면 새 후보로 나타날 수 있습니다.
      </p>
      {!device && (
        <label>
          확인 문구
          <input
            aria-label="전체 초기화 확인 문구"
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
            placeholder="전체 관측 기록 초기화"
            disabled={busy}
          />
        </label>
      )}
      <label className="connected-check">
        <input
          type="checkbox"
          aria-label="관측 기록 삭제 확인"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          disabled={busy}
        />
        <span>삭제 범위와 기존 관제 데이터 보존을 확인했습니다.</span>
      </label>
      {error && (
        <div className="notice warning" role="alert">
          {error}
        </div>
      )}
      <div className="modal-footer">
        <button className="button secondary" disabled={busy} onClick={onClose}>
          취소
        </button>
        <button className="button danger" disabled={!allowed || busy} onClick={() => void remove()}>
          {busy ? '삭제 중…' : device ? '관측 기록 삭제' : '전체 관측 기록 초기화'}
        </button>
      </div>
    </dialog>
  )
}
