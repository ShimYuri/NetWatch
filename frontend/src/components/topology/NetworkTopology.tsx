import { memo, useMemo, useState } from 'react'
import { Background, BackgroundVariant, Controls, Handle, Position, ReactFlow } from '@xyflow/react'
import type { Connection, Node, NodeChange, NodeProps } from '@xyflow/react'
import type { Device } from '../../types/device'
import type { DeviceMetricMessage, SocketConnectionStatus } from '../../types/monitoring'
import {
  addTopologyLink,
  defaultTopologyPositions,
  deviceKey,
  emptyTopology,
  parseTopology,
  TOPOLOGY_STORAGE_KEY,
  topologyLinkId,
  visibleTopology,
} from '../../utils/topologyLayout'
import type { TopologyLayout, TopologyPoint } from '../../utils/topologyLayout'
import { formatLatency, statusLabel, typeLabel } from '../../utils/format'
import { SourceBadge } from '../ui/StatusBadge'
import { Icon } from '../ui/Icon'
import { EmptyState } from '../ui/PageState'
import { DataFreshness } from '../monitoring/DataFreshness'
import { useMonitoring } from '../../context/MonitoringContext'
import { measurementFreshness } from '../../utils/measurement'
import '@xyflow/react/dist/style.css'
import './topology.css'

type DeviceNode = Node<
  { device: Device; metric?: DeviceMetricMessage; onSelect: (id: number) => void },
  'device'
>
const TopologyDevice = memo(function TopologyDevice({ data, selected }: NodeProps<DeviceNode>) {
  const { device, metric, onSelect } = data
  const { now } = useMonitoring()
  const freshness = measurementFreshness(metric, now)
  const stale = freshness === 'STALE' || freshness === 'EMPTY'
  return (
    <div
      className={`topology-device tone-${stale ? 'unknown' : device.status.toLowerCase()} ${selected ? 'is-selected' : ''}`}
    >
      <Handle type="target" position={Position.Left} aria-label="연결 도착점" />
      <button
        type="button"
        className="topology-node-button nodrag"
        aria-pressed={selected}
        onClick={() => onSelect(device.id)}
        aria-label={`${device.name} · ${statusLabel[device.status]} 선택`}
      >
        <span className="topology-node-top">
          <Icon
            name={
              device.type === 'COMPUTER'
                ? 'computer'
                : device.type === 'SERVER'
                  ? 'server'
                  : 'network'
            }
            size={20}
          />
          <span>{typeLabel[device.type]}</span>
          <i className="status-dot" />
          {stale
            ? '관측 대기'
            : device.collectionMode === 'LOCAL_INTERFACE' && device.status === 'OFFLINE'
              ? '연결 없음'
              : statusLabel[device.status]}
        </span>
        <strong title={device.name}>{device.name}</strong>
        <span className="mono">{device.ipAddress}</span>
        <span className="topology-node-bottom">
          <SourceBadge source={device.collectionMode} />
          <span>
            {metric?.collectionError
              ? '수집 오류'
              : metric
                ? metric.reachable
                  ? device.collectionMode === 'LOCAL_INTERFACE'
                    ? '인터페이스 연결'
                    : formatLatency(metric.latencyMs)
                  : '응답 없음'
                : '수집 대기'}
          </span>
        </span>
        <DataFreshness metric={metric} />
      </button>
      <span className="topology-drag-grip" aria-hidden="true">
        ⠿
      </span>
      <Handle type="source" position={Position.Right} aria-label="연결 시작점" />
    </div>
  )
})
const nodeTypes = { device: TopologyDevice }

interface Props {
  devices: Device[]
  histories: Record<number, DeviceMetricMessage[]>
  selectedId?: number
  onSelect: (id: number) => void
  connectionStatus: SocketConnectionStatus
}
export function NetworkTopology({
  devices,
  histories,
  selectedId,
  onSelect,
  connectionStatus,
}: Props) {
  const [layout, setLayout] = useState(() => {
    try {
      return parseTopology(localStorage.getItem(TOPOLOGY_STORAGE_KEY))
    } catch {
      return emptyTopology()
    }
  })
  const [positions, setPositions] = useState<Record<string, TopologyPoint>>({})
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('배치와 연결은 이 브라우저에 저장됩니다.')
  const [source, setSource] = useState('')
  const [target, setTarget] = useState('')
  const clean = useMemo(() => visibleTopology(layout, devices), [layout, devices])
  const nodes = useMemo<DeviceNode[]>(() => {
    const defaults = defaultTopologyPositions(devices)
    return devices.map((device) => ({
      id: deviceKey(device),
      type: 'device',
      position:
        positions[deviceKey(device)] ??
        clean.positions[deviceKey(device)] ??
        defaults[deviceKey(device)],
      data: { device, metric: histories[device.id]?.at(-1), onSelect },
      selected: device.id === selectedId,
      dragHandle: '.topology-drag-grip',
      ariaLabel: `${device.name} 배치`,
    }))
  }, [devices, histories, selectedId, onSelect, clean.positions, positions])
  const edges = useMemo(
    () =>
      clean.links.map((link) => ({
        ...link,
        id: topologyLinkId(link),
        type: 'smoothstep',
        selectable: false,
        className: 'topology-manual-edge',
        ariaLabel: '사용자 구성 연결 · 실제 링크 상태 미확인',
      })),
    [clean.links],
  )
  const save = (next: TopologyLayout) => {
    setLayout(next)
    try {
      localStorage.setItem(TOPOLOGY_STORAGE_KEY, JSON.stringify(next))
      setNotice('이 브라우저에 저장했습니다.')
    } catch {
      setNotice('저장소를 사용할 수 없어 새로고침하면 변경이 사라집니다.')
    }
  }
  const connect = ({ source, target }: Connection) => {
    const next = addTopologyLink(clean, { source, target }, devices)
    if (next.links.length === clean.links.length) {
      setNotice('서로 다른 장비를 선택하세요. 이미 있는 연결은 추가하지 않습니다.')
      return
    }
    save(next)
  }
  const moveNodes = (changes: NodeChange<DeviceNode>[]) => {
    const moving: Record<string, TopologyPoint> = {}
    for (const change of changes) {
      if (change.type === 'position' && change.position) moving[change.id] = change.position
    }
    if (Object.keys(moving).length) setPositions((current) => ({ ...current, ...moving }))
  }
  const connected = connectionStatus === 'CONNECTED'
  return (
    <section className="topology-panel" aria-label="네트워크 토폴로지">
      <div className="topology-heading">
        <div>
          <span className="eyebrow">NETWORK OPERATIONS / TOPOLOGY</span>
          <h2>네트워크 토폴로지</h2>
        </div>
        <span className={`topology-live ${connected ? 'is-live' : ''}`}>
          <i className="status-dot" />
          {connected ? 'LIVE · 상태 수신 중' : '연결 대기 · 마지막 수신 상태'}
        </span>
      </div>
      <div className="topology-toolbar">
        <p>
          <strong>{devices.length}</strong> 장비 <span>/</span> <strong>{edges.length}</strong> 구성
          연결
        </p>
        <button
          className="button secondary"
          aria-pressed={editing}
          onClick={() => setEditing(!editing)}
        >
          {editing ? '연결 편집 완료' : '연결 편집'}
        </button>
      </div>
      <label className="topology-mobile-selection">
        진단할 장비
        <select
          aria-label="토폴로지 장비 선택"
          value={selectedId ?? ''}
          onChange={(event) => onSelect(Number(event.target.value))}
        >
          <option value="" disabled>
            장비 선택
          </option>
          {devices.map((device) => (
            <option key={device.id} value={device.id}>
              {device.name} · {statusLabel[device.status]}
            </option>
          ))}
        </select>
      </label>
      <div className="topology-canvas">
        {devices.length === 0 ? (
          <EmptyState
            title="등록된 장비가 없습니다"
            description="장비를 등록하면 토폴로지에 자동으로 나타납니다."
          />
        ) : (
          <ReactFlow<DeviceNode>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={moveNodes}
            onNodeDragStop={(_event, node) =>
              save({ ...clean, positions: { ...clean.positions, [node.id]: node.position } })
            }
            onConnect={connect}
            nodesConnectable={editing}
            nodesFocusable={false}
            edgesFocusable={false}
            deleteKeyCode={null}
            fitView
            fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
            minZoom={0.15}
            maxZoom={1.6}
            ariaLabelConfig={{
              'controls.zoomIn.ariaLabel': '토폴로지 확대',
              'controls.zoomOut.ariaLabel': '토폴로지 축소',
              'controls.fitView.ariaLabel': '전체 장비 보기',
            }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1}
              color="var(--canvas-grid)"
            />
            <Controls showInteractive={false} />
          </ReactFlow>
        )}
      </div>
      <div className="topology-footnote">
        <div className="topology-legend" aria-label="토폴로지 상태 범례">
          {(
            ['ONLINE', 'WARNING', 'CRITICAL', 'OFFLINE', 'COLLECTION_ERROR', 'UNKNOWN'] as const
          ).map((status) => (
            <span className={`tone-${status.toLowerCase()}`} key={status}>
              <i className="status-dot" />
              {statusLabel[status]}
            </span>
          ))}
        </div>
        <p>점선은 사용자 구성 관계입니다. 실제 케이블·링크 상태를 측정하지 않습니다.</p>
        <p className="topology-help">장비 클릭: 진단 · ⠿ 드래그: 배치 · 빈 공간 드래그: 이동</p>
      </div>
      {editing && (
        <div className="topology-editor">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              connect({ source, target, sourceHandle: null, targetHandle: null })
            }}
          >
            <label>
              시작 장비
              <select
                aria-label="연결 시작 장비"
                value={source}
                onChange={(event) => setSource(event.target.value)}
                required
              >
                <option value="">장비 선택</option>
                {devices.map((device) => (
                  <option key={device.id} value={deviceKey(device)}>
                    {device.name}
                  </option>
                ))}
              </select>
            </label>
            <span aria-hidden="true">↔</span>
            <label>
              도착 장비
              <select
                aria-label="연결 도착 장비"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                required
              >
                <option value="">장비 선택</option>
                {devices.map((device) => (
                  <option key={device.id} value={deviceKey(device)}>
                    {device.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="button primary" type="submit">
              연결 추가
            </button>
          </form>
          <ul aria-label="구성 연결 목록">
            {clean.links.map((link) => (
              <li key={topologyLinkId(link)}>
                <span>
                  {devices.find((device) => deviceKey(device) === link.source)?.name} ↔{' '}
                  {devices.find((device) => deviceKey(device) === link.target)?.name}
                </span>
                <button
                  className="text-button"
                  onClick={() =>
                    save({
                      ...clean,
                      links: clean.links.filter(
                        (item) => topologyLinkId(item) !== topologyLinkId(link),
                      ),
                    })
                  }
                >
                  연결 제거
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="topology-save-status" role="status">
        {notice}
      </p>
    </section>
  )
}
