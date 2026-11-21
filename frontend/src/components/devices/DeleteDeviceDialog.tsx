import { useEffect, useId, useRef, useState } from 'react'
import type { Device } from '../../types/device'
import { deleteDevice } from '../../api/deviceApi'
import { getApiError } from '../../api/client'

export function DeleteDeviceDialog({
  device,
  onClose,
  onDeleted,
}: {
  device: Device
  onClose: () => void
  onDeleted: () => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const el = dialog.current
    el?.showModal()
    return () => el?.close()
  }, [])
  async function remove() {
    setBusy(true)
    try {
      await deleteDevice(device.id)
      await onDeleted()
      onClose()
    } catch (cause) {
      setError(getApiError(cause))
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal compact"
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="modal-heading">
        <h2 id={id}>장비를 삭제할까요?</h2>
      </div>
      <p>
        <strong>{device.name}</strong>의 모니터링을 중단하고 장비 목록에서 제외합니다. 기존 지표와
        이벤트 이력은 보관되며, 해당 IP는 재등록할 수 없습니다.
      </p>
      {error && (
        <div className="notice danger" role="alert">
          {error}
        </div>
      )}
      <div className="modal-footer">
        <button className="button secondary" disabled={busy} onClick={onClose}>
          취소
        </button>
        <button className="button danger" disabled={busy} onClick={() => void remove()}>
          {busy ? '삭제 중…' : '장비 삭제'}
        </button>
      </div>
    </dialog>
  )
}
