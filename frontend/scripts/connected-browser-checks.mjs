import assert from 'node:assert/strict'

export async function runConnectedChecks(qa) {
  const {
    call,
    evaluate,
    waitFor,
    clickText,
    navigate,
    screenshot,
    setField,
    assertDark,
    checks,
    errors,
    setIntercept,
  } = qa
  const stamp = new Date(Date.now() - 60000).toISOString()
  let fingerprint = 'a'.repeat(64),
    revision = 1,
    session = null,
    activePosts = 0,
    passivePosts = 0,
    registerPosts = 0,
    puts = 0,
    failReads = false
  let policy = {
    enabled: false,
    eligible: false,
    scopeAllowed: true,
    status: 'NOT_APPROVED',
    currentFingerprint: 'a'.repeat(64),
    currentCidr: '192.168.50.0/24',
    approvedCidr: null,
    intervalSeconds: 120,
    approvedAt: null,
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastError: null,
  }
  let deletes = 0,
    resets = 0,
    policyPosts = 0
  const monitored = []
  const row = (id, ipAddress, extra = {}) => ({
    id,
    version: 0,
    discoveryCount: 1,
    networkKey: 'mock-lan',
    networkCidr: '192.168.50.0/24',
    ipAddress,
    macAddress: '02-11-22-33-44-55',
    hostname: null,
    userName: null,
    observedName: null,
    deviceType: 'UNKNOWN',
    typeSource: 'UNKNOWN',
    connectionType: 'UNKNOWN',
    connectionSource: 'UNKNOWN',
    notes: '',
    confirmed: false,
    firstSeenAt: stamp,
    lastSeenAt: stamp,
    lastRespondedAt: null,
    lastCheckedAt: null,
    responseSource: 'DISCOVERY',
    pingStatus: 'UNTESTED',
    discoveryMethod: 'NEIGHBOR_CACHE',
    neighborState: 'STALE',
    status: 'OBSERVED',
    currentNetwork: true,
    monitoredDeviceId: null,
    registrationState: 'NONE',
    identityUncertain: true,
    ...extra,
  })
  const rows = [
    row(101, '192.168.50.4', {
      macAddress: null,
      observedName: 'Mock 실행 PC',
      deviceType: 'COMPUTER',
      typeSource: 'LOCAL_INTERFACE',
      status: 'LOCAL',
      discoveryMethod: 'LOCAL_INTERFACE',
      identityUncertain: false,
    }),
    row(102, '192.168.50.2', {
      status: 'RESPONDING',
      lastRespondedAt: stamp,
      lastCheckedAt: stamp,
      pingStatus: 'RESPONDED',
    }),
    row(103, '192.168.50.3'),
  ]
  const events = [102, 103].map((candidateId, n) => ({
    id: n + 1,
    candidateId,
    ipAddress: rows[n + 1].ipAddress,
    createdAt: stamp,
    message: `새 장비 후보가 발견되었습니다: ${rows[n + 1].ipAddress} · DHCP·비공개 MAC일 수 있습니다.`,
  }))
  const snapshot = () => ({
    revision,
    generatedAt: new Date().toISOString(),
    currentNetworkKey: 'mock-lan',
    networkCidr: '192.168.50.0/24',
    scopeAvailable: true,
    automaticObservation: { ...policy, currentFingerprint: fingerprint },
    totalStored: rows.length,
    truncated: false,
    lastScanAt: session?.startedAt ?? stamp,
    lastScanState: session?.state ?? 'COMPLETED',
    summary: {
      discovered: rows.length,
      responding: rows.filter((r) => r.status === 'RESPONDING').length,
      observed: rows.filter((r) => r.status === 'OBSERVED').length,
      newCandidates: rows.filter((r) => r.id !== 101 && !r.confirmed).length,
      monitored: monitored.length,
    },
    devices: rows,
    events,
  })
  const detail = (r) => ({
    device: r,
    addressHistory: [],
    history: [
      {
        id: r.id,
        sessionId: 51,
        ipAddress: r.ipAddress,
        macAddress: r.macAddress,
        method: r.discoveryMethod,
        responseStatus: r.pingStatus,
        neighborState: r.neighborState,
        observedAt: stamp,
        lastObservedAt: stamp,
        source: 'DISCOVERY',
        occurrences: 1,
        latencyMs: null,
        errorCode: null,
      },
    ],
    possibleRelatedIds: r.id === 102 ? [103] : [],
  })
  const network = {
    interfaces: [
      {
        index: 12,
        name: 'Mock LAN',
        up: true,
        virtual: false,
        ipv4: ['192.168.50.4/24'],
        kind: 'ETHERNET',
      },
    ],
    interfaceIndex: 12,
    interfaceName: 'Mock LAN',
    interfaceKind: 'ETHERNET',
    ipv4: '192.168.50.4',
    prefixLength: 24,
    subnetMask: '255.255.255.0',
    gateway: '192.168.50.1',
    connected: true,
    checkedAt: stamp,
    error: null,
    note: 'Test fixture',
  }
  function makeSession(mode) {
    return {
      id: 52,
      version: 0,
      mode,
      state: mode === 'ACTIVE' ? 'RUNNING' : 'COMPLETED',
      startedAt: stamp,
      completedAt: mode === 'ACTIVE' ? null : stamp,
      deadlineAt: new Date(Date.now() + 300000).toISOString(),
      approvedAt: mode === 'ACTIVE' ? stamp : null,
      interfaceIndex: 12,
      interfaceName: 'Mock LAN',
      localIp: network.ipv4,
      gateway: network.gateway,
      passiveCidr: '192.168.50.0/24',
      activeCidr: '192.168.50.0/24',
      fingerprint,
      concurrency: 4,
      requestsPerSecond: 4,
      probeTimeoutMs: 2500,
      totalCount: 253,
      processedCount: 1,
      resultCount: 0,
      message: 'Mock 탐색 · 실제 패킷 없음',
      candidates: [],
    }
  }
  setIntercept(async ({ requestId, request }) => {
    const url = new URL(request.url),
      path = url.pathname
    if (!path.startsWith('/api/')) {
      await call('Fetch.continueRequest', { requestId })
      return
    }
    let body = [],
      code = 200
    if (path === '/api/connected-devices') {
      if (failReads) {
        code = 503
        body = { message: 'Mock 관측 조회 실패' }
      } else body = snapshot()
    } else if (path === '/api/connected-devices/observation-policy') {
      if (request.method === 'POST') {
        assert.deepEqual(JSON.parse(request.postData), {
          approved: true,
          fingerprint,
          intervalSeconds: 300,
        })
        policyPosts++
        policy = {
          ...policy,
          intervalSeconds: 300,
          enabled: true,
          eligible: true,
          status: 'READY',
          approvedCidr: '192.168.50.0/24',
          approvedAt: stamp,
        }
      } else policy = { ...policy, enabled: false, eligible: false, status: 'NOT_APPROVED' }
      revision++
      body = { ...policy, currentFingerprint: fingerprint }
    } else if (path === '/api/connected-devices/deletion-preview')
      body = {
        revision,
        candidates: rows.length,
        observationRows: rows.length,
        events: events.length,
      }
    else if (path === '/api/connected-devices/history') {
      assert.deepEqual(JSON.parse(request.postData), {
        approved: true,
        revision,
        confirmation: '전체 관측 기록 초기화',
      })
      resets++
      rows.splice(0)
      events.splice(0)
      policy = { ...policy, enabled: false, eligible: false, status: 'NOT_APPROVED' }
      revision++
      body = {}
    } else if (path === '/api/connected-devices/sync') body = { sessions: 1, nextBefore: null }
    else if (path.startsWith('/api/connected-devices/')) {
      const selected = rows.find((r) => r.id === Number(path.split('/')[3]))
      assert.ok(selected)
      if (request.method === 'DELETE') {
        assert.deepEqual(JSON.parse(request.postData), {
          approved: true,
          version: selected.version,
        })
        deletes++
        rows.splice(rows.indexOf(selected), 1)
        for (let i = events.length - 1; i >= 0; i--)
          if (events[i].candidateId === selected.id) events.splice(i, 1)
        revision++
        body = {}
      } else if (path.endsWith('/register')) {
        assert.deepEqual(JSON.parse(request.postData), {
          approved: true,
          version: selected.version,
        })
        registerPosts++
        if (!monitored.length)
          monitored.push({
            id: 901,
            name: selected.userName || 'Mock 관제',
            type: selected.deviceType,
            ipAddress: selected.ipAddress,
            hostname: null,
            snmpEnabled: false,
            status: 'UNKNOWN',
            createdAt: stamp,
            updatedAt: stamp,
            collectionMode: 'PING',
            simulationScenario: 'NORMAL',
            lastRespondedAt: null,
            monitoringStartedAt: stamp,
            localBinding: null,
            dataSource: 'REAL',
            lastObservedAt: null,
            consecutiveFailures: 0,
          })
        selected.monitoredDeviceId = 901
        selected.registrationState = 'SAME_IP'
        revision++
        body = monitored[0]
      } else {
        if (request.method === 'PUT') {
          const data = JSON.parse(request.postData)
          assert.equal(data.version, selected.version)
          puts++
          Object.assign(selected, data, {
            version: selected.version + 1,
            typeSource: data.deviceType === 'UNKNOWN' ? 'UNKNOWN' : 'USER',
            connectionSource: data.connectionType === 'UNKNOWN' ? 'UNKNOWN' : 'USER',
          })
          revision++
        }
        body = detail(selected)
      }
    } else if (path === '/api/discovery/scope')
      body = {
        scope: {
          network,
          passiveCidr: '192.168.50.0/24',
          activeCidr: '192.168.50.0/24',
          fingerprint,
          passiveAllowed: true,
          activeAllowed: true,
          targetCount: 253,
          blockedReason: null,
        },
        concurrency: 4,
        requestsPerSecond: 4,
        probeTimeoutMs: 2500,
        totalTimeoutMs: 300000,
        cooldownMs: 30000,
      }
    else if (path === '/api/discovery/sessions') body = session ? [session] : []
    else if (path.endsWith('/cancel')) {
      assert.equal(request.method, 'POST')
      session = {
        ...session,
        version: session.version + 1,
        state: 'CANCELLED',
        completedAt: new Date().toISOString(),
      }
      body = session
    } else if (path.startsWith('/api/discovery/sessions/')) body = session
    else if (path === '/api/discovery/passive') {
      passivePosts++
      assert.deepEqual(JSON.parse(request.postData), { fingerprint })
      session = makeSession('PASSIVE')
      body = session
    } else if (path === '/api/discovery/active') {
      activePosts++
      assert.deepEqual(JSON.parse(request.postData), {
        approved: true,
        fingerprint,
        cidr: '192.168.50.0/24',
      })
      session = makeSession('ACTIVE')
      body = session
    } else if (path === '/api/devices') body = monitored
    else if (path === '/api/local-network') body = network
    else if (path === '/api/local-network/mode')
      body = { simulationAllowed: false, dataSource: 'REAL' }
    else assert.equal(request.method, 'GET', `예상하지 않은 실행 요청 ${path}`)
    await call('Fetch.fulfillRequest', {
      requestId,
      responseCode: code,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body: Buffer.from(JSON.stringify(body)).toString('base64'),
    })
  })
  await call('Fetch.enable', { patterns: [{ urlPattern: '*://*/api/*', requestStage: 'Request' }] })
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__connectedSends=[];const send=WebSocket.prototype.send;WebSocket.prototype.send=function(s){window.__connectedSends.push(String(s));return send.call(this,s)};const Base=window.WebSocket;window.WebSocket=class extends Base{constructor(...a){super(...a);this.addEventListener('message',e=>{if(String(e.data).includes('destination:/topic/connected-devices')&&!String(e.data).includes('mock-connected'))e.stopImmediatePropagation()})}}`,
  })
  await navigate('/connected-devices')
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length === 3 && document.querySelector('.connected-active input')",
    '발견 목록과 동적 탐색 범위',
  )
  await assertDark()
  assert.equal(activePosts + passivePosts, 0)
  await evaluate("document.querySelector('.connected-active').open=true")
  assert.equal(
    await evaluate(
      "[...document.querySelectorAll('button')].find(b=>b.textContent==='승인한 범위 탐색').disabled",
    ),
    true,
  )
  rows.push(
    row(105, '192.168.50.77', {
      status: 'STALE',
      currentNetwork: false,
      firstSeenAt: new Date(Date.now() - 172800000).toISOString(),
      lastSeenAt: new Date(Date.now() - 172800000).toISOString(),
    }),
  )
  revision++
  await clickText('저장 현황 새로고침')
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length===4",
    '전체 기록에 다른 네트워크의 과거 장비 포함',
  )
  await clickText('과거 관측')
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length===1 && document.querySelector('.connected-table').textContent.includes('50.77')",
    '과거 관측 탭',
  )
  await clickText('최근 응답')
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length===1 && document.querySelector('.connected-table').textContent.includes('50.2')",
    '실제 응답 근거만 최근 응답 탭',
  )
  await clickText('새 장비 후보')
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length===2",
    '새 원격 미확인 후보 탭',
  )
  await clickText('전체 기록')
  await evaluate('document.querySelector(\'[aria-label="192.168.50.77 장비 상세 열기"]\').click()')
  await waitFor(
    "document.querySelector('.connected-detail')?.textContent.includes('누적 관측 횟수')",
    '누적 횟수와 주소 이력 상세',
  )
  await clickText('이 장비의 관측 기록 삭제')
  await waitFor("document.querySelector('dialog[open]')", '개별 삭제 확인')
  assert.equal(await evaluate("document.querySelector('dialog .danger').disabled"), true)
  await clickText('취소')
  assert.equal(deletes, 0)
  await clickText('이 장비의 관측 기록 삭제')
  await evaluate('document.querySelector(\'[aria-label="관측 기록 삭제 확인"]\').click()')
  await clickText('관측 기록 삭제')
  await waitFor(
    "!document.querySelector('dialog[open]') && document.querySelectorAll('.connected-table tbody tr').length===3",
    '관측 기록만 개별 삭제',
  )
  assert.equal(deletes, 1)
  await evaluate('document.querySelector(\'[aria-label="개인 LAN 자동 관측 허용"]\').click()')
  await setField('[aria-label="자동 관측 주기"]', '300')
  await clickText('이 개인 LAN에서 자동 관측 켜기')
  await waitFor(
    "document.querySelector('.observation-automatic')?.textContent.includes('백엔드 주기 관측 사용 중')",
    '개인 LAN 승인 후 백엔드 자동 관측',
  )
  assert.equal(policyPosts, 1)
  assert.equal(activePosts, 0)
  assert.equal(
    await evaluate('document.querySelector(\'[aria-label="자동 관측 주기"]\').value'),
    '300',
  )
  assert.ok(
    await evaluate(
      "document.querySelector('.observation-automatic').textContent.includes('5분 간격')",
    ),
  )
  checks.push(
    '전체/최근/과거/새 후보 탭 · 누적 횟수 · 개별 삭제 확인/취소 · 개인 LAN 자동 관측 설정',
  )
  await setField('[aria-label="발견 장비 검색"]', '50.2')
  await waitFor("document.querySelectorAll('.connected-table tbody tr').length===1", 'IP 검색')
  await evaluate("document.querySelector('.connected-device-button').click()")
  await waitFor(
    "document.querySelector('.connected-editor') && document.querySelector('.connected-detail').textContent.includes('제조사')",
    '후보 상세와 불확실성 설명',
  )
  await setField('[aria-label="사용자 지정 이름"]', '내 테스트 전화')
  await setField('[aria-label="사용자 지정 장비 유형"]', 'COMPUTER')
  await setField('[aria-label="사용자 지정 연결 방식"]', 'WIRELESS')
  await setField('[aria-label="장비 메모"]', '사용자 지정 연결 메모')
  await evaluate('document.querySelector(\'[aria-label="사용자 확인 기기"]\').click()')
  await clickText('사용자 정보 저장')
  await waitFor(
    "document.querySelector('.connected-table')?.textContent.includes('내 테스트 전화') && document.querySelector('.connected-table')?.textContent.includes('무선 · 사용자 지정')",
    '사용자 이름·유형·메모·확인 저장',
  )
  assert.equal(puts, 1)
  await evaluate('document.querySelector(\'[aria-label="Ping 관제 등록 승인"]\').click()')
  await clickText('Ping 관제 대상으로 등록')
  await waitFor(
    "document.querySelector('.connected-detail a')?.textContent.includes('관제 상세') || document.querySelector('.connected-detail')?.textContent.includes('같은 IP의 관제 상세 열기')",
    '관제 등록과 기존 상세 연결',
  )
  assert.equal(registerPosts, 1)
  await setField('[aria-label="발견 장비 검색"]', '')
  await screenshot('connected-devices-desktop.png')
  checks.push('발견/관제 구분 · 검색 · 상세/이력 · 사용자 정보 저장 · 승인 후 기존 관제 등록')
  await clickText('이웃 캐시 새로고침')
  await waitFor(
    "document.querySelector('.connected-progress')?.textContent.includes('관측 완료')",
    '공유 수동 탐색 실행',
  )
  assert.equal(passivePosts, 1)
  assert.equal(activePosts, 0)
  await evaluate('document.querySelector(\'[aria-label="개인 서브넷 탐색 승인"]\').click()')
  await waitFor(
    "![...document.querySelectorAll('button')].find(b=>b.textContent==='승인한 범위 탐색').disabled",
    '명시적 승인 후 능동 버튼 활성',
  )
  await clickText('승인한 범위 탐색')
  await waitFor(
    "document.querySelector('.connected-progress')?.textContent.includes('탐색 진행 중')",
    '능동 탐색 진행률',
  )
  await clickText('탐색 취소')
  await waitFor(
    "document.querySelector('.connected-progress')?.textContent.includes('사용자 취소')",
    '탐색 취소와 부분 결과 유지',
  )
  await evaluate('document.querySelector(\'[aria-label="개인 서브넷 탐색 승인"]\').click()')
  fingerprint = 'b'.repeat(64)
  await waitFor(
    '!document.querySelector(\'[aria-label="개인 서브넷 탐색 승인"]\').checked',
    '네트워크 변경 후 승인 무효화',
    10000,
  )
  assert.equal(activePosts, 1)
  checks.push(
    '기존 Discovery API 재사용 · 승인/범위 · 진행률/취소 · 네트워크 변경 재승인 · 자동 실행 없음',
  )
  rows.push(row(104, '192.168.50.9'))
  revision++
  await waitFor(
    "window.__connectedSends.some(f=>f.includes('destination:/topic/connected-devices'))",
    '기존 소켓의 후보 변경 구독',
  )
  const subscription = await evaluate(
    "window.__connectedSends.findLast(f=>f.includes('destination:/topic/connected-devices')).match(/(?:^|\\n)id:([^\\n]+)/)[1]",
  )
  const frame = `MESSAGE\ndestination:/topic/connected-devices\nsubscription:${subscription}\nmessage-id:mock-connected\n\n${JSON.stringify({ type: 'CONNECTED_DEVICES_CHANGED', reason: 'DISCOVERY', candidateId: null, revision, occurredAt: new Date().toISOString() })}\0`
  await evaluate(
    `window.__qaSockets.find(s=>s.url.endsWith('/ws')&&s.readyState===1).dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(frame)}}))`,
  )
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length===4",
    '소켓 알림으로 신규 후보 갱신',
  )
  await navigate('/')
  await waitFor(
    "document.querySelector('.connected-dashboard')?.textContent.includes('발견 장비 4개') && document.querySelectorAll('.topology-device').length===1",
    'Dashboard 발견 후보와 관제 토폴로지 구분',
  )
  assert.equal(await evaluate("document.querySelectorAll('.react-flow__edge').length"), 0)
  await navigate('/alerts')
  await waitFor(
    'document.querySelector(\'[aria-label="발견 후보 알림 연동"] a[href*="candidate="]\')',
    '기존 알림 화면에 새 후보 연동',
  )
  await evaluate(
    'document.querySelector(\'[aria-label="발견 후보 알림 연동"] a[href*="candidate="]\').click()',
  )
  await waitFor("document.querySelector('.connected-detail')", '후보 알림에서 관측 상세 이동')
  checks.push(
    '단일 소켓으로 후보 갱신 · Dashboard 요약 · 관제 등록 장비만 토폴로지 · 연결 추정 없음',
  )
  await call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await navigate('/connected-devices')
  await waitFor(
    "document.querySelectorAll('.connected-table tbody tr').length===4",
    '모바일 관측 목록',
  )
  assert.ok(
    await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),
    '390px 가로 넘침 없음',
  )
  await screenshot('connected-devices-mobile.png')
  failReads = true
  await clickText('저장 현황 새로고침')
  await waitFor("document.body.textContent.includes('Mock 관측 조회 실패')", '수집 조회 실패 표시')
  assert.equal(await evaluate("document.querySelectorAll('.connected-table tbody tr').length"), 4)
  assert.equal(activePosts, 1)
  assert.equal(registerPosts, 1)
  assert.equal(
    await evaluate("window.__qaSockets.filter(s=>s.url.endsWith('/ws')&&s.readyState===1).length"),
    1,
  )
  checks.push('390px 화면 · 조회 실패 시 마지막 관측 유지 · 실행 POST 재전송 없음 · 단일 WebSocket')
  failReads = false
  await clickText('저장 현황 새로고침')
  await waitFor("!document.body.textContent.includes('Mock 관측 조회 실패')", '조회 복구')
  await evaluate("document.querySelector('.observation-tools').open=true")
  await clickText('전체 관측 이력 초기화…')
  await waitFor("document.querySelector('dialog[open]')", '전체 초기화 범위 확인')
  await evaluate('document.querySelector(\'[aria-label="관측 기록 삭제 확인"]\').click()')
  assert.equal(await evaluate("document.querySelector('dialog .danger').disabled"), true)
  await setField('[aria-label="전체 초기화 확인 문구"]', '전체 관측 기록 초기화')
  await clickText('전체 관측 기록 초기화')
  await waitFor(
    "!document.querySelector('dialog[open]') && !document.querySelector('.connected-table tbody tr')",
    '확인 문구 후 전체 초기화',
  )
  assert.equal(resets, 1)
  assert.equal(monitored.length, 1)
  assert.equal(policy.enabled, false)
  checks.push('전체 초기화 별도 확인 문구 · 관제 Device 보존 · 자동 관측 중지')
  assert.deepEqual(errors, [])
}
