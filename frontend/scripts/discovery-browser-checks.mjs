import assert from 'node:assert/strict'

export async function runDiscoveryChecks(qa) {
  const {
    call,
    evaluate,
    waitFor,
    clickText,
    navigate,
    screenshot,
    assertDark,
    setField,
    checks,
    errors,
    setIntercept,
  } = qa
  const stamp = new Date(Date.now() - 60000).toISOString()
  let fingerprint = 'a'.repeat(64)
  let session = null
  let passivePosts = 0
  let activePosts = 0
  let registrationPosts = 0
  let failReads = false
  let registered = []
  const candidate = (id, ip, method, response, mac = null) => ({
    id,
    ipAddress: ip,
    macAddress: mac,
    name: null,
    type: 'UNKNOWN',
    method,
    responseStatus: response,
    neighborState: method === 'NEIGHBOR_CACHE' ? 'STALE' : null,
    latencyMs: null,
    discoveredAt: stamp,
    lastObservedAt: stamp,
    message: 'Mock 관측 · 현재 온라인/장비 부재 확정 없음',
    errorCode: null,
    monitoredDeviceId: null,
    registrationState: 'NONE',
  })
  const makeSession = (id, mode, state) => ({
    id,
    version: 2,
    mode,
    state,
    startedAt: stamp,
    completedAt: state === 'RUNNING' ? null : stamp,
    deadlineAt: new Date(Date.now() + 300000).toISOString(),
    approvedAt: mode === 'ACTIVE' ? stamp : null,
    interfaceIndex: 12,
    interfaceName: 'Mock Ethernet',
    localIp: '192.168.50.4',
    gateway: '192.168.50.1',
    passiveCidr: '192.168.50.0/29',
    activeCidr: '192.168.50.0/29',
    fingerprint,
    concurrency: 4,
    requestsPerSecond: 4,
    probeTimeoutMs: 2500,
    totalCount: 5,
    processedCount: mode === 'ACTIVE' ? 1 : 5,
    resultCount: 3,
    message: 'Mock 탐색 관측 결과',
    candidates: [
      candidate(1, '192.168.50.1', 'GATEWAY', 'UNTESTED'),
      candidate(2, '192.168.50.2', 'NEIGHBOR_CACHE', 'CACHE_ONLY', '02-11-22-33-44-55'),
      candidate(3, '192.168.50.3', 'ICMP', 'NO_RESPONSE'),
    ],
  })
  setIntercept(async ({ requestId, request }) => {
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/discovery') && !path.startsWith('/api/devices')) {
      await call('Fetch.continueRequest', { requestId })
      return
    }
    let body
    let code = 200
    if (path.startsWith('/api/devices')) {
      if (request.method === 'POST') {
        const values = JSON.parse(request.postData)
        assert.equal(values.type, 'UNKNOWN')
        assert.equal(values.snmpEnabled, false)
        assert.equal(values.collectionMode, 'PING')
        registrationPosts++
        body = {
          ...values,
          id: 901,
          status: 'UNKNOWN',
          createdAt: stamp,
          updatedAt: stamp,
          lastRespondedAt: null,
          dataSource: 'REAL',
          lastObservedAt: null,
          localBinding: null,
          consecutiveFailures: 0,
        }
        registered = [body]
        code = 201
      } else body = path === '/api/devices' ? registered : registered[0]
    } else if (failReads && request.method === 'GET') {
      code = 503
      body = { message: 'Mock 탐색 조회 오류' }
    } else if (path.endsWith('/scope'))
      body = {
        scope: {
          network: {
            interfaces: [
              {
                index: 12,
                name: 'Mock Ethernet',
                up: true,
                virtual: false,
                ipv4: ['192.168.50.4/29'],
                kind: 'ETHERNET',
              },
            ],
            interfaceIndex: 12,
            interfaceName: 'Mock Ethernet',
            interfaceKind: 'ETHERNET',
            ipv4: '192.168.50.4',
            prefixLength: 29,
            subnetMask: '255.255.255.248',
            gateway: '192.168.50.1',
            connected: true,
            checkedAt: stamp,
            error: null,
            note: 'Mock only',
          },
          passiveCidr: '192.168.50.0/29',
          activeCidr: '192.168.50.0/29',
          fingerprint,
          passiveAllowed: true,
          activeAllowed: true,
          targetCount: 5,
          blockedReason: null,
        },
        concurrency: 4,
        requestsPerSecond: 4,
        probeTimeoutMs: 2500,
        totalTimeoutMs: 300000,
        cooldownMs: 1000,
      }
    else if (path.endsWith('/passive')) {
      assert.deepEqual(JSON.parse(request.postData), { fingerprint })
      passivePosts++
      session = makeSession(1, 'PASSIVE', 'COMPLETED')
      body = session
      code = 202
    } else if (path.endsWith('/active')) {
      assert.deepEqual(JSON.parse(request.postData), {
        approved: true,
        fingerprint,
        cidr: '192.168.50.0/29',
      })
      activePosts++
      session = makeSession(2, 'ACTIVE', 'RUNNING')
      body = session
      code = 202
    } else if (path.endsWith('/cancel')) {
      session = { ...session, version: 4, state: 'CANCELLED', completedAt: stamp }
      body = session
    } else if (path.endsWith('/sessions')) body = session ? [{ ...session, candidates: [] }] : []
    else body = session
    await call('Fetch.fulfillRequest', {
      requestId,
      responseCode: code,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body: Buffer.from(JSON.stringify(body)).toString('base64'),
    })
  })
  await call('Fetch.enable', {
    patterns: ['*://*/api/discovery*', '*://*/api/devices*'].map((urlPattern) => ({
      urlPattern,
      requestStage: 'Request',
    })),
  })
  await navigate('/discovery')
  await waitFor(
    "document.body.textContent.includes('아직 탐색 이력이 없습니다') && document.body.textContent.includes('192.168.50.0/29')",
    '초기 빈 이력과 동적 범위',
  )
  assert.equal(passivePosts + activePosts, 0, '조회만으로 탐색 자동 실행 금지')
  await evaluate("document.querySelector('.discovery-active-options').open = true")
  assert.equal(
    await evaluate("document.querySelector('.discovery-active-action button').disabled"),
    true,
  )
  await assertDark()
  checks.push('동적 범위 표시 · 자동 실행 없음 · 명시적 승인 전 능동 탐색 차단')
  await clickText('이웃 캐시 조회')
  await waitFor(
    "document.querySelectorAll('.discovery-table tbody tr').length === 3",
    '수동 캐시 결과',
  )
  assert.equal(passivePosts, 1)
  assert.equal(activePosts, 0)
  assert.ok(
    await evaluate(
      "document.body.textContent.includes('캐시 · 응답 미검사') && document.body.textContent.includes('ICMP 미응답 · 존재 미확인')",
    ),
  )
  await setField('[aria-label="발견 IP 검색"]', '50.2')
  await waitFor("document.querySelectorAll('.discovery-table tbody tr').length === 1", 'IP 검색')
  await evaluate("document.querySelector('.discovery-candidate-name').click()")
  await waitFor('document.querySelector(\'[aria-label="장비 후보 상세"]\')', '후보 관측 근거 상세')
  await clickText('관제 등록')
  await waitFor("document.querySelector('dialog[open]')", '기존 장비 폼 재사용')
  assert.equal(await evaluate("document.querySelector('dialog select').value"), 'UNKNOWN')
  await evaluate("document.querySelector('dialog form').requestSubmit()")
  await waitFor(
    "!document.querySelector('dialog[open]') && document.querySelector('.discovery-table a')?.textContent.includes('동일 IP 등록됨')",
    '선택 등록과 중복 표시 동기화',
  )
  assert.equal(registrationPosts, 1)
  checks.push('캐시/미응답 의미 · IP 검색 · 근거 상세 · 기존 CRUD 선택 등록 · 중복 표시')
  await screenshot('discovery-desktop.png')
  await evaluate("document.querySelector('.discovery-approval input').click()")
  await waitFor(
    "!document.querySelector('.discovery-active-action button').disabled",
    '승인한 범위 실행 가능',
  )
  await clickText('승인한 범위 탐색')
  await waitFor(
    "document.querySelector('.discovery-running') && document.querySelector('progress')?.value === 1",
    '능동 탐색 진행률',
  )
  assert.equal(activePosts, 1)
  await clickText('탐색 취소')
  await waitFor(
    "document.querySelector('.discovery-results h2')?.textContent === '사용자 취소'",
    '취소 후 부분 결과 보존',
  )
  assert.ok(
    await evaluate("document.querySelector('.discovery-progress').textContent.includes('20%')"),
  )
  checks.push('승인 CIDR 요청 · 중복 버튼 차단 · 진행률 · 취소 후 부분 결과 유지')
  await evaluate("document.querySelector('.discovery-approval input').click()")
  fingerprint = 'b'.repeat(64)
  await clickText('범위·이력 새로고침')
  await waitFor(
    "!document.querySelector('.discovery-approval input').checked && document.querySelector('.discovery-active-action button').disabled",
    '네트워크 변경 시 승인 무효화',
  )
  failReads = true
  await clickText('범위·이력 새로고침')
  await waitFor(
    "document.body.textContent.includes('Mock 탐색 조회 오류')",
    '조회 오류와 기존 이력 유지',
  )
  assert.equal(activePosts, 1)
  assert.equal(passivePosts, 1)
  failReads = false
  await clickText('범위·이력 새로고침')
  await waitFor("!document.body.textContent.includes('Mock 탐색 조회 오류')", '조회 오류 복구')
  checks.push('네트워크 변경 시 재승인 · 조회 오류 복구 · POST 자동 재전송 없음')
  await call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await navigate('/discovery?session=2')
  await waitFor("document.querySelector('.discovery-table')", '모바일 결과 화면')
  assert.ok(
    await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),
    '390px 가로 넘침 없음',
  )
  await screenshot('discovery-mobile.png')
  await navigate('/')
  await waitFor(
    "document.querySelectorAll('.topology-device').length === 1",
    '등록 장비 토폴로지 표시',
  )
  assert.equal(
    await evaluate("document.querySelectorAll('.react-flow__edge').length"),
    0,
    '동일 서브넷 자동 연결 없음',
  )
  await waitFor(
    "window.__qaSockets.filter(s => s.url.endsWith('/ws') && s.readyState === 1).length === 1",
    '기존 단일 소켓 유지',
  )
  checks.push('390px 반응형 · 등록 장비 토폴로지 · 자동 연결 없음 · 기존 단일 WebSocket')
  assert.deepEqual(errors, [])
}
