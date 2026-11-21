import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type {
  Device,
  DeviceRequest,
  DeviceType,
  CollectionMode,
  SimulationScenario,
} from '../../types/device'
import { getMonitoringMode } from '../../api/localNetworkApi'
import { getApiError } from '../../api/client'
import { isIPv4 } from '../../utils/deviceValidation'
import { Icon } from '../ui/Icon'

export function DeviceForm({
  device,
  onClose,
  onSave,
  initialValues,
  notice,
}: {
  device: Device | null
  onClose: () => void
  onSave: (request: DeviceRequest) => Promise<void>
  initialValues?: Partial<DeviceRequest>
  notice?: string
}) {
  const titleId = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [values, setValues] = useState<DeviceRequest>(() =>
    device
      ? {
          name: device.name,
          type: device.type,
          ipAddress: device.ipAddress,
          hostname: device.hostname,
          snmpEnabled: device.snmpEnabled,
          collectionMode: device.collectionMode,
          simulationScenario: device.simulationScenario,
        }
      : {
          name: '',
          type: 'SERVER',
          ipAddress: '',
          hostname: '',
          snmpEnabled: false,
          collectionMode: 'PING',
          simulationScenario: 'NORMAL',
          ...initialValues,
        },
  )
  const [simulationAllowed, setSimulationAllowed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    void getMonitoringMode(controller.signal)
      .then((mode) => {
        if (!controller.signal.aborted) setSimulationAllowed(mode.simulationAllowed === true)
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])
  const managed = Boolean(device?.localBinding)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!values.name.trim() || !isIPv4(values.ipAddress.trim())) {
      setError('장비명과 올바른 IPv4 주소를 입력해 주세요.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await onSave({ ...values, name: values.name.trim(), ipAddress: values.ipAddress.trim() })
      onClose()
    } catch (cause) {
      setError(getApiError(cause))
    } finally {
      setSaving(false)
    }
  }
  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        if (!saving) onClose()
      }}
    >
      <form onSubmit={(event) => void submit(event)}>
        <div className="modal-heading">
          <div>
            <span className="eyebrow">DEVICE MANAGEMENT</span>
            <h2 id={titleId}>{device ? '장비 정보 수정' : '새 장비 등록'}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="닫기"
            disabled={saving}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <p className="muted form-intro">
          소유하거나 관리 권한이 있는 장비만 등록하세요. 로컬 PC 주소는 네트워크 정보에서 자동
          관리합니다.
        </p>
        {notice && <div className="notice">{notice}</div>}
        {error && (
          <div className="notice danger" role="alert">
            {error}
          </div>
        )}
        <fieldset disabled={saving}>
          <label>
            장비명 <span>*</span>
            <input
              required
              maxLength={100}
              value={values.name}
              onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))}
              placeholder="예: 사무실 코어 스위치"
            />
          </label>
          <div className="form-row">
            <label>
              장비 종류
              <select
                disabled={managed}
                value={values.type}
                onChange={(e) => setValues((v) => ({ ...v, type: e.target.value as DeviceType }))}
              >
                <option value="UNKNOWN">미확인</option>
                <option value="SERVER">서버</option>
                <option value="COMPUTER">컴퓨터</option>
                <option value="ROUTER">라우터</option>
                <option value="SWITCH">스위치</option>
              </select>
            </label>
            <label>
              IPv4 주소 <span>*</span>
              <input
                disabled={managed}
                required
                maxLength={15}
                value={values.ipAddress}
                onChange={(e) => setValues((v) => ({ ...v, ipAddress: e.target.value }))}
                placeholder="192.168.0.1"
              />
            </label>
          </div>
          <label>
            호스트명 <small>선택</small>
            <input
              maxLength={253}
              value={values.hostname ?? ''}
              onChange={(e) => setValues((v) => ({ ...v, hostname: e.target.value }))}
              placeholder="예: core-switch-01"
            />
          </label>
          <label>
            수집 모드
            <select
              disabled={managed}
              value={values.collectionMode}
              onChange={(e) =>
                setValues((v) => ({ ...v, collectionMode: e.target.value as CollectionMode }))
              }
            >
              <option value="PING">실제 장비 · Ping</option>
              {values.collectionMode === 'LOCAL_INTERFACE' && (
                <option value="LOCAL_INTERFACE">실제 로컬 인터페이스</option>
              )}
              {simulationAllowed && <option value="SIMULATION">시연 장비 · 시뮬레이션</option>}
            </select>
          </label>
          {values.collectionMode === 'SIMULATION' ? (
            <>
              <div className="notice">
                CPU·메모리·트래픽과 연결 상태를 생성합니다. 입력한 IP로 Ping을 전송하지 않습니다.
              </div>
              <label>
                시뮬레이션 시나리오
                <select
                  value={values.simulationScenario}
                  onChange={(e) =>
                    setValues((v) => ({
                      ...v,
                      simulationScenario: e.target.value as SimulationScenario,
                    }))
                  }
                >
                  <option value="NORMAL">정상 · 안정적인 성능</option>
                  <option value="WARNING">경고 · CPU 약 84%</option>
                  <option value="CRITICAL">심각 · CPU 약 94%</option>
                  <option value="DOWN">장애 · 응답 없음</option>
                </select>
              </label>
            </>
          ) : (
            <div className="notice">
              실제 연결 여부와 응답시간을 측정합니다. CPU·메모리·트래픽은 별도 수집기가 필요합니다.
            </div>
          )}
        </fieldset>
        <div className="modal-footer">
          <button type="button" className="button secondary" disabled={saving} onClick={onClose}>
            취소
          </button>
          <button className="button primary" disabled={saving}>
            {saving ? '저장 중…' : device ? '변경사항 저장' : '장비 등록'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
