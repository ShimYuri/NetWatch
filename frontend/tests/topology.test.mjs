import test from 'node:test'
import assert from 'node:assert/strict'
import {
  addTopologyLink,
  defaultTopologyPositions,
  deviceKey,
  emptyTopology,
  parseTopology,
  topologyLinkId,
  visibleTopology,
} from '../src/utils/topologyLayout.ts'

const devices = [
  { id: 1, ipAddress: '127.0.0.1', type: 'ROUTER' },
  { id: 2, ipAddress: '192.0.2.2', type: 'SWITCH' },
  { id: 3, ipAddress: '192.0.2.3', type: 'SERVER' },
]
const [source, target] = devices.map(deviceKey)
const link = { source, target }

test('장비를 타입별로 배치하고 실제 연결을 추측하지 않는다', () => {
  const positions = defaultTopologyPositions(devices)
  assert.equal(Object.keys(positions).length, 3)
  assert.ok(positions[source].x < positions[target].x)
  assert.deepEqual(defaultTopologyPositions([...devices].reverse()), positions)
  assert.deepEqual(emptyTopology().links, [])
})
test('저장된 배치와 연결을 새로고침 후 복원한다', () => {
  const layout = { version: 1, positions: { [source]: { x: 123, y: -45 } }, links: [link] }
  assert.deepEqual(parseTopology(JSON.stringify(layout)), layout)
})
test('잘못된 저장값, 미래 버전, 과도한 입력을 안전하게 무시한다', () => {
  for (const raw of [
    null,
    '{bad',
    'null',
    '[]',
    JSON.stringify({ ...emptyTopology(), version: 2 }),
    ' '.repeat(500001),
    JSON.stringify({ ...emptyTopology(), links: Array(2001).fill(link) }),
  ]) {
    assert.deepEqual(parseTopology(raw), emptyTopology())
  }
})
test('손상된 좌표와 자기 연결, 역방향 중복 연결을 제외한다', () => {
  const layout = parseTopology(
    JSON.stringify({
      version: 1,
      positions: {
        [source]: { x: 100001, y: 5 },
        [target]: { x: '9', y: 5 },
        __proto__: { x: 1, y: 1 },
      },
      links: [
        link,
        { source: target, target: source },
        { source, target: source },
        { source: 'invalid', target },
        null,
      ],
    }),
  )
  assert.deepEqual(layout.positions, {})
  assert.deepEqual(layout.links, [link])
  assert.equal(topologyLinkId(link), topologyLinkId({ source: target, target: source }))
})
test('사용자 연결만 추가하고 자기 연결·없는 장비·중복은 차단한다', () => {
  const layout = addTopologyLink(emptyTopology(), link, devices)
  assert.deepEqual(layout.links, [link])
  for (const candidate of [
    link,
    { source: target, target: source },
    { source, target: source },
    { source, target: '999@192.0.2.99' },
  ]) {
    assert.deepEqual(addTopologyLink(layout, candidate, devices), layout)
  }
})
test('삭제 장비의 연결과 배치를 숨기고 재사용된 ID에 적용하지 않는다', () => {
  const layout = {
    version: 1,
    positions: { [source]: { x: 1, y: 2 }, [target]: { x: 3, y: 4 } },
    links: [link],
  }
  assert.deepEqual(visibleTopology(layout, [devices[0]]), {
    version: 1,
    positions: { [source]: { x: 1, y: 2 } },
    links: [],
  })
  assert.deepEqual(
    visibleTopology(
      layout,
      devices.map((device) => ({ ...device, ipAddress: '192.0.2.100' })),
    ),
    emptyTopology(),
  )
})
test('새 장비의 기본 배치가 기존 장비의 저장된 위치를 덮어쓰지 않는다', () => {
  const layout = { version: 1, positions: { [source]: { x: 99, y: 88 } }, links: [] }
  const result = visibleTopology(layout, [
    ...devices,
    { id: 4, ipAddress: '192.0.2.4', type: 'SWITCH' },
  ])
  assert.deepEqual(result.positions[source], { x: 99, y: 88 })
  assert.deepEqual(
    defaultTopologyPositions([...devices, { id: 4, ipAddress: '192.0.2.4', type: 'SWITCH' }])[
      '4@192.0.2.4'
    ],
    { x: 285, y: 155 },
  )
})
