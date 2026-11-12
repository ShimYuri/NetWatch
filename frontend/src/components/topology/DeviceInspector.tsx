import { Link } from 'react-router-dom'
import type { Device } from '../../types/device'
import type { DeviceMetricMessage, MonitoringEventMessage } from '../../types/monitoring'
import { formatDate, formatNumber, formatLatency, typeLabel } from '../../utils/format'
import { SourceBadge, StatusBadge } from '../ui/StatusBadge'
import { Icon } from '../ui/Icon'
import { DataFreshness } from '../monitoring/DataFreshness'
import { TrafficMini } from '../monitoring/TrafficPanel'

export function DeviceInspector({
  device,
  metric,
  events,
}: {
  device?: Device
  metric?: DeviceMetricMessage
  events: MonitoringEventMessage[]
}) {
  const active = events.filter(
    (event) => event.deviceId === device?.id && event.eventStatus === 'ACTIVE',
  )
  return (
    <aside className="device-inspector" aria-label="선택 장비 진단">
      <span className="eyebrow">DEVICE INSPECTOR</span>
      <h2>선택 장비 진단</h2>
      {device ? (
        <>
          <div className="inspector-device">
            <span className="inspector-icon">
              <Icon
                name={
                  device.type === 'COMPUTER'
                    ? 'computer'
                    : device.type === 'SERVER'
                      ? 'server'
                      : 'network'
                }
                size={27}
              />
            </span>
            <div>
              <span>{typeLabel[device.type]}</span>
              <h3>{device.name}</h3>
              <p className="mono">{device.ipAddress}</p>
            </div>
          </div>
          <div className="inspector-badges">
            <StatusBadge status={device.status} source={device.collectionMode} />
            <SourceBadge source={device.collectionMode} />
          </div>
          <DataFreshness metric={metric} />
          <TrafficMini deviceId={device.id} />
          <dl className="inspector-readings">
            <div>
              <dt>응답 지연</dt>
              <dd>
                {device.collectionMode === 'LOCAL_INTERFACE'
                  ? '측정 미지원'
                  : formatLatency(metric?.latencyMs)}
              </dd>
            </div>
            <div>
              <dt>패킷 손실</dt>
              <dd>
                {device.collectionMode === 'LOCAL_INTERFACE'
                  ? '측정 미지원'
                  : formatNumber(metric?.packetLossPercent, '%')}
              </dd>
            </div>
            <div>
              <dt>진행 중 Alert</dt>
              <dd>
                {active.length}
                <small>건</small>
              </dd>
            </div>
            <div>
              <dt>마지막 표본 수신</dt>
              <dd>{metric ? formatDate(metric.collectedAt) : '수집 대기'}</dd>
            </div>
          </dl>
          <p className="inspector-source-note">
            {device.collectionMode === 'SIMULATION'
              ? '시뮬레이션 장비입니다. 성능과 장애 상태는 시연용으로 생성됩니다.'
              : device.collectionMode === 'LOCAL_INTERFACE'
                ? '실제 로컬 인터페이스·IPv4·경로를 관측합니다. 자기 Ping과 가상 성능값을 사용하지 않습니다.'
                : '실제 Ping으로 응답 여부를 확인합니다. CPU·메모리·트래픽은 별도 수집기가 필요합니다.'}
          </p>
          <Link className="button primary" to={`/devices/${device.id}`}>
            상세 진단 열기 <Icon name="arrow" size={15} />
          </Link>
        </>
      ) : (
        <p className="inspector-source-note">장비를 등록한 뒤 토폴로지에서 선택하세요.</p>
      )}
    </aside>
  )
}
