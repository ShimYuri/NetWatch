import { useCallback, useMemo, useState } from 'react'
import { useMonitoring } from '../context/MonitoringContext'
import { createDevice, updateDevice } from '../api/deviceApi'
import type { Device, DeviceStatus } from '../types/device'
import { DeviceTable } from '../components/devices/DeviceTable'
import { DeviceForm } from '../components/devices/DeviceForm'
import { DeleteDeviceDialog } from '../components/devices/DeleteDeviceDialog'
import { LoadingState, ErrorState } from '../components/ui/PageState'
import { Icon } from '../components/ui/Icon'
import { statusLabel } from '../utils/format'
import StatusSummary from '../components/dashboard/StatusSummary'
import { sortDevices } from '../utils/deviceSorting'
import type { DeviceSort } from '../utils/deviceSorting'

export default function DevicesPage() {
  const { devices, histories, loading, error, refresh } = useMonitoring()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<DeviceStatus | ''>('')
  const [type, setType] = useState('')
  const [sort, setSort] = useState<DeviceSort>('status')
  const [editor, setEditor] = useState<{ device: Device | null } | null>(null)
  const [deleting, setDeleting] = useState<Device | null>(null)
  const edit = useCallback((device: Device) => setEditor({ device }), [])
  const remove = useCallback((device: Device) => setDeleting(device), [])
  const filtered = useMemo(
    () =>
      sortDevices(
        devices.filter(
          (d) =>
            (!status || d.status === status) &&
            (!type || d.type === type) &&
            `${d.name} ${d.ipAddress}`.toLowerCase().includes(query.trim().toLowerCase()),
        ),
        sort,
      ),
    [devices, status, type, query, sort],
  )
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DEVICE INVENTORY</span>
          <h1>
            장비 관리<span className="heading-dot">.</span>
          </h1>
          <p>네트워크 장비를 등록하고 상태를 한곳에서 관리하세요.</p>
        </div>
        <button className="button primary" onClick={() => setEditor({ device: null })}>
          <Icon name="plus" size={17} />
          장비 등록
        </button>
      </div>
      <StatusSummary devices={devices} />
      <section className="panel">
        <div className="panel-heading">
          <div>
            <h2>
              전체 장비 <span className="count-badge">{devices.length}</span>
            </h2>
            <p className="muted small">소유·관리 권한이 있는 실제 장비를 관제합니다.</p>
          </div>
          <span className="muted small">{filtered.length}개 표시</span>
        </div>
        <div className="filter-bar">
          <label className="search-field">
            <Icon name="search" size={17} />
            <input
              aria-label="장비명 또는 IP 주소 검색"
              placeholder="장비명 또는 IP 주소 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="상태 필터"
            value={status}
            onChange={(e) => setStatus(e.target.value as DeviceStatus | '')}
          >
            <option value="">모든 상태</option>
            {Object.entries(statusLabel).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="장비 종류 필터"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">모든 종류</option>
            <option value="ROUTER">라우터</option>
            <option value="SWITCH">스위치</option>
            <option value="SERVER">서버</option>
            <option value="UNKNOWN">미확인</option>
            <option value="COMPUTER">컴퓨터</option>
          </select>
          <select
            aria-label="장비 정렬"
            value={sort}
            onChange={(event) => setSort(event.target.value as DeviceSort)}
          >
            <option value="status">응답 이상 우선</option>
            <option value="name">이름순</option>
            <option value="ip">IP순</option>
            <option value="response">최근 응답순</option>
          </select>
          {(query || status || type) && (
            <button
              className="text-button"
              onClick={() => {
                setQuery('')
                setStatus('')
                setType('')
              }}
            >
              초기화
            </button>
          )}
        </div>
        {loading ? (
          <LoadingState />
        ) : error && !devices.length ? (
          <ErrorState message={error} onRetry={() => void refresh()} />
        ) : (
          <DeviceTable devices={filtered} histories={histories} onEdit={edit} onDelete={remove} />
        )}
      </section>
      {editor && (
        <DeviceForm
          device={editor.device}
          onClose={() => setEditor(null)}
          onSave={async (request) => {
            if (editor.device) await updateDevice(editor.device.id, request)
            else await createDevice(request)
            await refresh()
          }}
        />
      )}
      {deleting && (
        <DeleteDeviceDialog
          device={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={refresh}
        />
      )}
    </>
  )
}
