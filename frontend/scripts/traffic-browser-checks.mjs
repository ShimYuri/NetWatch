import assert from 'node:assert/strict'

// HTTP와 소켓 프레임을 테스트 전용으로 공급한다. 실제 장비에 SNMP를 보내지 않는다.
export async function runTrafficChecks(qa) {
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
  const now = Date.now()
  const stamp = (n) => new Date(now + n * 1000).toISOString()
  const local = {
    id: 701,
    name: 'Mock Local PC',
    type: 'COMPUTER',
    ipAddress: '192.168.50.4',
    hostname: null,
    snmpEnabled: false,
    status: 'ONLINE',
    createdAt: stamp(-60),
    updatedAt: stamp(0),
    collectionMode: 'LOCAL_INTERFACE',
    simulationScenario: 'NORMAL',
    lastRespondedAt: stamp(0),
    monitoringStartedAt: stamp(-60),
    localBinding: 'LOCAL_HOST',
    dataSource: 'REAL',
    lastObservedAt: stamp(0),
    consecutiveFailures: 0,
  }
  const router = {
    ...local,
    id: 702,
    name: 'Mock Managed Router',
    type: 'ROUTER',
    ipAddress: '192.168.50.2',
    collectionMode: 'PING',
    localBinding: null,
  }
  const sample = (id, offset, source = 'LOCAL_OS') => ({
    id,
    deviceId: source === 'LOCAL_OS' ? 701 : 702,
    interfaceId: source === 'LOCAL_OS' ? 'test-nic' : 'ifIndex:1',
    interfaceName: source === 'LOCAL_OS' ? 'Mock Ethernet' : 'Mock SNMP port',
    interfaceKind: source === 'LOCAL_OS' ? 'ETHERNET' : 'SNMP_INTERFACE',
    primaryInterface: source === 'LOCAL_OS',
    connected: true,
    dataSource: source,
    metricType: 'INTERFACE_TRAFFIC',
    rxBytes: '1234567890123',
    txBytes: '234567890',
    rxPackets: '10000',
    txPackets: '5000',
    errors: '0',
    discards: '0',
    rxBytesPerSecond: 100000,
    txBytesPerSecond: 50000,
    rxMbps: 0.8,
    txMbps: 0.4,
    counterBits: 64,
    counterAt: stamp(offset),
    collectedAt: stamp(offset),
    status: 'OK',
    errorCode: null,
  })
  let latest = sample(800, 0)
  let view = {
    deviceId: 702,
    version: 0,
    status: 'NOT_CONFIGURED',
    enabled: false,
    configurationReady: true,
    profileId: 'test-profile',
    protocol: 'V3',
    expectedIp: router.ipAddress,
    networkFingerprint: 'a'.repeat(64),
    approvedAt: null,
    lastCheckedAt: null,
    sysDescr: null,
    uptimeTicks: null,
    errorCode: null,
    message: 'Mock 전용 · Ping 상태와 별도 · CPU·메모리 미지원',
  }
  let enablePosts = 0
  let testPosts = 0
  let failTraffic = false
  setIntercept(async ({ requestId, request }) => {
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/')) {
      await call('Fetch.continueRequest', { requestId })
      return
    }
    let code = 200,
      body
    if (path === '/api/devices') body = [local, router]
    else if (path.endsWith('/traffic') || path === '/api/traffic/latest') {
      if (failTraffic) {
        code = 503
        body = { message: 'Mock 트래픽 수집 오류' }
      } else
        body = path.includes('/702/')
          ? view.enabled
            ? [sample(900, 0, 'SNMP')]
            : []
          : [sample(799, -10), latest]
    } else if (path.includes('/snmp')) {
      if (path.endsWith('/enable')) {
        assert.deepEqual(JSON.parse(request.postData), {
          approved: true,
          profileId: 'updated-profile',
          expectedIp: router.ipAddress,
          fingerprint: view.networkFingerprint,
        })
        enablePosts++
        view = {
          ...view,
          version: 2,
          status: 'CONNECTED',
          enabled: true,
          approvedAt: stamp(0),
          lastCheckedAt: stamp(0),
          sysDescr: 'Test Agent only',
          uptimeTicks: 123400,
        }
        router.snmpEnabled = true
      } else if (path.endsWith('/test')) {
        testPosts++
        view = {
          ...view,
          version: 3,
          status: 'AUTH_FAILED',
          errorCode: 'SECURITY_REPORT',
        }
      } else if (request.method === 'DELETE') {
        view = { ...view, version: 4, status: 'NOT_CONFIGURED', enabled: false }
        router.snmpEnabled = false
      }
      body = path.includes('/701/')
        ? {
            ...view,
            deviceId: 701,
            configurationReady: false,
            enabled: false,
            status: 'NOT_CONFIGURED',
            profileId: null,
          }
        : view
    } else if (/\/api\/devices\/\d+$/.test(path))
      body = path.endsWith('/701') ? local : router
    else if (path.endsWith('/quality')) {
      code = 503
      body = { message: 'Mock Ping 품질 조회 생략' }
    } else if (path.includes('/devices/')) body = []
    else {
      await call('Fetch.continueRequest', { requestId })
      return
    }
    await call('Fetch.fulfillRequest', {
      requestId,
      responseCode: code,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body: Buffer.from(JSON.stringify(body)).toString('base64'),
    })
  })
  await call('Fetch.enable', {
    patterns: ['*://*/api/traffic*', '*://*/api/devices*'].map(
      (urlPattern) => ({ urlPattern, requestStage: 'Request' }),
    ),
  })
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source:
      `window.__qaSentFrames=[]; const trafficSend=WebSocket.prototype.send; WebSocket.prototype.send=function(s){window.__qaSentFrames.push(String(s));return trafficSend.call(this,s)};
      const TrafficMockSocket=window.WebSocket;window.WebSocket=class extends TrafficMockSocket {constructor(...args){super(...args);this.addEventListener('message',event=>{const frame=String(event.data);if(frame.includes('destination:/topic/traffic')){try{const sample=JSON.parse(frame.substring(frame.indexOf(String.fromCharCode(10,10))+2).split(String.fromCharCode(0))[0]);if(![701,702].includes(sample.deviceId))event.stopImmediatePropagation()}catch{}}})}}`,
  })
  async function deliver(row) {
    await waitFor(
      "window.__qaSentFrames.some(f => f.includes('destination:/topic/traffic'))",
      '기존 소켓 트래픽 구독',
    )
    const subscription = await evaluate(
      "window.__qaSentFrames.findLast(f => f.includes('destination:/topic/traffic')).match(/(?:^|\\n)id:([^\\n]+)/)[1]",
    )
    const frame = `MESSAGE\ndestination:/topic/traffic\nsubscription:${subscription}\nmessage-id:traffic-${row.id}\n\n${JSON.stringify(row)}\0`
    await evaluate(
      `window.__qaSockets.find(s=>s.url.endsWith('/ws')&&s.readyState===1).dispatchEvent(new MessageEvent('message',{data:${JSON.stringify(frame)}}))`,
    )
  }
  await navigate('/')
  await waitFor(
    "document.querySelector('.traffic-readings')?.textContent.includes('0.8 Mbps') && document.querySelector('[aria-label=\"실측 RX TX 그래프\"]')",
    'Dashboard 실제 출처 트래픽과 차트',
  )
  await assertDark()
  assert.ok(
    await evaluate(
      "document.querySelector('.traffic-panel').textContent.includes('공유기 전체 WAN 트래픽을 의미하지 않습니다')",
    ),
  )
  latest = { ...sample(802, 1), rxMbps: 2.4, rxBytesPerSecond: 300000 }
  await deliver(latest)
  await waitFor(
    "document.querySelector('.traffic-readings')?.textContent.includes('2.4 Mbps')",
    '소켓 프레임으로 Dashboard 갱신',
  )
  await deliver(sample(801, -5))
  await deliver(latest)
  assert.ok(
    await evaluate(
      "document.querySelector('.traffic-readings').textContent.includes('2.4 Mbps')",
    ),
  )
  checks.push(
    'Dashboard 실측 출처·WAN 구분 · 기존 소켓 갱신 · 중복/역순 메시지 보호',
  )
  await screenshot('traffic-dashboard.png')
  await navigate('/devices/702')
  await waitFor(
    "document.querySelector('.snmp-panel')?.textContent.includes('미설정')",
    'SNMP 상태와 기본 관제 유지',
  )
  assert.equal(enablePosts, 0)
  assert.equal(
    await evaluate("document.querySelector('.snmp-actions .primary').disabled"),
    true,
  )
  await evaluate("document.querySelector('.snmp-consent input').click()")
  // 같은 LAN에서 대상 IP와 프로필만 바뀌어도 이전 체크 상태를 재사용하지 않는다.
  view = { ...view, version: 1, expectedIp: '192.168.50.3', profileId: 'updated-profile' }
  router.ipAddress = view.expectedIp
  await waitFor(
    "document.querySelector('.snmp-facts')?.textContent.includes('updated-profile') && !document.querySelector('.snmp-consent input').checked && document.querySelector('.snmp-actions .primary').disabled",
    'IP·프로필 변경 시 기존 동의 해제',
    12000,
  )
  await clickText('승인 후 연결 테스트·수집')
  assert.equal(enablePosts, 0, '이전 대상의 동의로는 요청하지 않음')
  await evaluate("document.querySelector('.snmp-consent input').click()")
  await clickText('승인 후 연결 테스트·수집')
  await waitFor(
    "document.querySelector('.snmp-panel')?.textContent.includes('SNMP 응답 확인')",
    '명시적 승인 후 SNMP 상태 표시',
  )
  assert.equal(enablePosts, 1)
  await deliver(sample(901, 1, 'SNMP'))
  await waitFor(
    "document.querySelector('.traffic-readings')?.textContent.includes('0.8 Mbps')",
    '장비 상세 SNMP 인터페이스 실시간 반영',
  )
  await clickText('다시 연결 테스트')
  await waitFor(
    "document.querySelector('.snmp-panel')?.textContent.includes('인증 또는 접근 권한 확인 필요')",
    'SNMP 인증 오류 분리',
  )
  assert.equal(testPosts, 1)
  assert.ok(
    await evaluate(
      "document.querySelector('.page-heading').textContent.includes('정상')",
    ),
    'SNMP 오류가 Ping 장애로 바뀌지 않음',
  )
  await screenshot('traffic-snmp-detail.png')
  await clickText('SNMP 수집 중지')
  await waitFor(
    "document.querySelector('.snmp-panel')?.textContent.includes('미설정')",
    '수집 승인 해제',
  )
  checks.push(
    'SNMP 기본 요청 없음 · IP/프로필 변경 시 재동의 · 인터페이스 상세 · 인증 실패/Ping 분리 · 중지',
  )
  await navigate('/devices/701')
  await waitFor(
    "document.querySelector('.traffic-readings')?.textContent.includes('2.4 Mbps')",
    'PC 상세 실측 동기화',
  )
  await setField('[aria-label="트래픽 조회 기간"]', '60')
  await evaluate(
    'window.__realNow=Date.now;Date.now=()=>window.__realNow()+45000',
  )
  await waitFor(
    "document.querySelector('.traffic-state')?.textContent.includes('갱신 중단') && document.querySelector('.traffic-readings')?.textContent.includes('데이터 없음')",
    '수집 중단 값과 0 구분',
    12000,
  )
  await evaluate('Date.now=window.__realNow')
  checks.push(
    '장비 상세/기간 조회 · 최신성 판단 · 수집 공백을 0 Mbps로 표시하지 않음',
  )
  await call('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  })
  await navigate('/devices/701')
  await waitFor("document.querySelector('.traffic-readings')", '모바일 트래픽')
  assert.ok(
    await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),
    '390px 가로 넘침 없음',
  )
  await screenshot('traffic-mobile.png')
  failTraffic = true
  await clickText('이력 새로고침')
  await waitFor(
    "document.querySelector('.traffic-panel')?.textContent.includes('Mock 트래픽 수집 오류')",
    '트래픽 API 오류 표시',
  )
  assert.equal(enablePosts, 1, '조회 실패 후 승인 POST 자동 재전송 없음')
  await waitFor(
    "window.__qaSockets.filter(s=>s.url.endsWith('/ws')&&s.readyState===1).length===1",
    '기존 단일 소켓 유지',
  )
  checks.push(
    '390px 반응형 · API 오류/기존값 보존 · 단일 WebSocket · POST 재전송 없음',
  )
  assert.deepEqual(errors, [])
}
