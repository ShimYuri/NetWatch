import type { Device } from '../../types/device'

interface StatusSummaryProps {
  devices: Device[]
}

function StatusSummary({ devices }: StatusSummaryProps) {
  const total = devices.length

  const online = devices.filter(
    (device) => device.status === 'ONLINE',
  ).length

  const warning = devices.filter(
    (device) => device.status === 'WARNING',
  ).length

  const critical = devices.filter(
    (device) => device.status === 'CRITICAL',
  ).length

  const offline = devices.filter(
    (device) => device.status === 'OFFLINE',
  ).length

  const unknown = devices.filter(
    (device) => device.status === 'UNKNOWN',
  ).length

  return (
    <section>
      <h2>Network Overview</h2>

      <div>
        <div>
          <strong>{total}</strong>
          <span>Total</span>
        </div>

        <div>
          <strong>{online}</strong>
          <span>Online</span>
        </div>

        <div>
          <strong>{warning}</strong>
          <span>Warning</span>
        </div>

        <div>
          <strong>{critical}</strong>
          <span>Critical</span>
        </div>

        <div>
          <strong>{offline}</strong>
          <span>Offline</span>
        </div>

        <div>
          <strong>{unknown}</strong>
          <span>Unknown</span>
        </div>
      </div>
    </section>
  )
}

export default StatusSummary