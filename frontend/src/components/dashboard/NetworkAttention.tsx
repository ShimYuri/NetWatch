import { useMonitoring } from '../../context/MonitoringContext'
import { measurementFreshness } from '../../utils/measurement'
import { statusLabel } from '../../utils/format'
import { sortDevices } from '../../utils/deviceSorting'
import { Icon } from '../ui/Icon'

export function NetworkAttention({ onSelect }: { onSelect: (id: number) => void }) {
  const { devices, histories, now } = useMonitoring()
  const real = devices.filter(device => device.collectionMode === 'PING')
  const attention = sortDevices(real.filter(device => device.status !== 'ONLINE' || measurementFreshness(histories[device.id]?.at(-1), now) !== 'FRESH'), 'status')
  return <section className="attention-panel" aria-label="실제 네트워크 관제 우선순위"><div><span className="eyebrow">OBSERVATION FIRST</span><h2><Icon name={attention.length ? 'bell' : 'pulse'} size={19} />{!real.length ? '실제 장비를 등록해 관제를 시작하세요' : attention.length ? `확인이 필요한 실제 장비 ${attention.length}대` : '실제 장비 응답 정상'}</h2><p>실제 Ping {real.length}대 · 시연 장비 {devices.length - real.length}대 별도 표시<br />ICMP 무응답은 장비 고장을 확정하지 않습니다. 수집 오류와 오래된 데이터를 함께 확인하세요.</p></div>
    <ul>{attention.slice(0, 4).map(device => <li key={device.id}><button onClick={() => onSelect(device.id)}><span>{device.name}</span><span className="attention-reason">{device.status !== 'ONLINE' ? statusLabel[device.status] : '갱신 상태 확인'}</span></button></li>)}</ul>
  </section>
}
