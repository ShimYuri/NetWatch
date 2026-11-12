import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertFixtureBackend, isCancelledInterception } from './browser-safety.mjs'

const appUrl = process.env.NETWATCH_FRONTEND_URL ?? 'http://127.0.0.1:5173'
const apiUrl = 'http://127.0.0.1:18080/api'
const chromePath =
  process.env.NETWATCH_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
await access(chromePath)
const output = await mkdtemp(join(tmpdir(), 'netwatch-browser-'))
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const checks = []
const errors = []
const debugPort = 19222
const browser = spawn(
  chromePath,
  [
    '--headless=new',
    '--no-first-run',
    '--disable-default-apps',
    '--disable-background-networking',
    '--disable-extensions',
    '--disable-component-update',
    '--disable-sync',
    '--no-default-browser-check',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${join(output, 'profile')}`,
    'about:blank',
  ],
  { windowsHide: true, stdio: 'ignore' },
)
let socket
try {
  let target
  for (let n = 0; n < 50; n++) {
    try {
      target = await (
        await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })
      ).json()
      break
    } catch {
      await delay(200)
    }
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Chrome 디버그 연결 실패')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    socket.onopen = resolve
    socket.onerror = reject
  })
  let sequence = 0
  let intercept
  const pending = new Map()
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data)
    if (data.method === 'Fetch.requestPaused' && intercept)
      void intercept(data.params).catch((error) => {
        if (!isCancelledInterception(error)) errors.push(String(error))
      })
    if (data.method === 'Runtime.exceptionThrown')
      errors.push(
        data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text,
      )
    if (data.id) {
      const handlers = pending.get(data.id)
      pending.delete(data.id)
      if (data.error) handlers?.reject(new Error(JSON.stringify(data.error)))
      else handlers?.resolve(data.result)
    }
  }
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence
      const timeout = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`${method} 시간 초과`))
      }, 15000)
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timeout)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timeout)
          reject(error)
        },
      })
      socket.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async (expression) => {
    const result = await call('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result?.value
  }
  const waitFor = async (expression, description, timeoutMs = 20000) => {
    for (let n = 0; n < timeoutMs / 200; n++) {
      if (await evaluate(`Boolean(${expression})`)) return
      await delay(200)
    }
    await screenshot('failure.png')
    console.error(
      JSON.stringify({ failed: description, screenshots: output, javascriptErrors: errors }),
    )
    throw new Error(`확인 실패: ${description}`)
  }
  const clickText = (text) =>
    evaluate(
      `(() => { const button = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw Error('버튼 없음'); button.click() })()`,
    )
  const navigate = async (path) => {
    await call('Page.navigate', { url: appUrl + path })
    await waitFor("document.querySelector('.page-heading') !== null", path)
  }
  const screenshot = async (name) => {
    await delay(400)
    const shot = await call('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    })
    await writeFile(join(output, name), Buffer.from(shot.data, 'base64'))
  }
  const assertDark = async () => {
    assert.equal(
      await evaluate('getComputedStyle(document.documentElement).colorScheme'),
      'dark',
      '다크 기본 테마',
    )
    assert.equal(
      await evaluate(
        "getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()",
      ),
      '#9bc9ae',
      '공통 세이지 토큰',
    )
  }
  const setField = (selector, value) =>
    evaluate(
      `(() => { const field = document.querySelector(${JSON.stringify(selector)}); if (!field) throw Error('필드 없음'); const prototype = field.tagName === 'SELECT' ? HTMLSelectElement.prototype : field.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(prototype, 'value').set.call(field, ${JSON.stringify(value)}); field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })()`,
    )

  await call('Page.enable')
  await call('Runtime.enable')
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__qaSockets = []; window.__qaMetrics = []; const NativeSocket = window.WebSocket; window.WebSocket = class extends NativeSocket { constructor(...args) { super(...args); window.__qaSockets.push(this); this.addEventListener('message', event => { const frame = String(event.data); if (frame.includes('destination:/topic/metrics')) { try { window.__qaMetrics.push(JSON.parse(frame.substring(frame.indexOf(String.fromCharCode(10,10))+2).split(String.fromCharCode(0))[0])); window.__qaMetrics = window.__qaMetrics.slice(-60) } catch {} } }) } };`,
  })
  if (process.argv.includes('--portfolio') || process.argv.includes('--portfolio-fixture')) {
    const { runPortfolioChecks } = await import('./portfolio-browser-checks.mjs')
    await runPortfolioChecks(
      { call, evaluate, navigate, waitFor, screenshot, checks, errors },
      appUrl,
      process.argv.includes('--portfolio-fixture'),
    )
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--history-live')) {
    const stored = await (await fetch(`${appUrl}/api/connected-devices`)).json()
    await navigate('/connected-devices')
    await waitFor(
      `document.querySelectorAll('.connected-table tbody tr').length === ${stored.devices.length}`,
      '실제 전체 누적 기록과 목록 일치',
    )
    assert.equal(
      await evaluate("document.querySelectorAll('.observation-tabs [role=tab]').length"),
      4,
    )
    assert.ok(
      await evaluate(
        "document.querySelector('.observation-automatic').textContent.includes('2분 간격')",
      ),
    )
    const pc = stored.devices.find((d) => d.discoveryMethod === 'LOCAL_INTERFACE')
    assert.ok(pc)
    await evaluate(
      `document.querySelector('[aria-label="${pc.ipAddress} 장비 상세 열기"]').click()`,
    )
    await waitFor(
      "document.querySelector('.connected-detail')?.textContent.includes('누적 관측 횟수')",
      '실제 누적 횟수와 상세 이력',
    )
    await waitFor(
      "document.querySelector('.connected-detail')?.textContent.includes('백엔드 자동 수동형 관측')",
      '실제 자동 관측 구간',
    )
    await screenshot('observation-history-live-desktop.png')
    await navigate('/alerts')
    await waitFor(
      'document.querySelector(\'[aria-label="발견 후보 알림 연동"]\')',
      '실제 후보 알림 연동',
    )
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await navigate('/connected-devices')
    await waitFor(
      "document.querySelectorAll('.observation-tabs [role=tab]').length===4",
      '모바일 관측 탭',
    )
    assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'))
    await screenshot('observation-history-live-mobile.png')
    assert.deepEqual(errors, [])
    checks.push('실측 누적 기록 · 자동 수동형 구간 · 기존 알림 연동 · 390px 화면 · 변경 요청 없음')
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--connected-live')) {
    const before = await (await fetch(`${appUrl}/api/connected-devices`)).json()
    await call('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__connectedFrames=[];const Base=window.WebSocket;window.WebSocket=class extends Base{constructor(...a){super(...a);this.addEventListener('message',e=>{const frame=String(e.data);if(frame.includes('destination:/topic/connected-devices'))window.__connectedFrames.push(frame)})}}`,
    })
    await navigate('/connected-devices')
    const current = before.devices.filter((d) => d.currentNetwork)
    await waitFor(
      `document.querySelectorAll('.connected-table tbody tr').length === ${current.length}`,
      '실제 관측과 목록 일치',
    )
    await assertDark()
    assert.ok(
      await evaluate(
        "document.querySelector('.connected-scope-note').textContent.includes('공유기 접속 명단이 아닌')",
      ),
    )
    await evaluate("document.querySelector('.connected-active').open=true")
    assert.equal(
      await evaluate(
        "[...document.querySelectorAll('button')].find(b=>b.textContent==='승인한 범위 탐색').disabled",
      ),
      true,
    )
    await waitFor(
      "![...document.querySelectorAll('button')].find(b=>b.textContent==='이웃 캐시 새로고침').disabled",
      '실제 수동 조회 가능',
    )
    await clickText('이웃 캐시 새로고침')
    await waitFor(
      "window.__connectedFrames.some(f=>f.includes('CONNECTED_DEVICES_CHANGED'))",
      '실제 발견 장비 WebSocket 알림',
      20000,
    )
    await waitFor(
      "document.querySelector('.connected-progress')?.textContent.includes('관측 완료')",
      '실제 수동 조회 완료',
      20000,
    )
    const latest = await (await fetch(`${appUrl}/api/connected-devices`)).json()
    assert.equal(new Set(latest.events.map((e) => e.candidateId)).size, latest.events.length)
    checks.push('실제 Neighbor 조회 · Discovery 공유 저장 · 단일 소켓 갱신 · 후보 알림 중복 없음')
    const remote = latest.devices.find(
      (d) => d.currentNetwork && d.discoveryMethod !== 'LOCAL_INTERFACE',
    )
    if (remote) {
      await evaluate(
        `document.querySelector('[aria-label="${remote.ipAddress} 장비 상세 열기"]').click()`,
      )
      await waitFor(
        "document.querySelector('.connected-detail')?.textContent.includes('발견 이력')",
        '실제 후보 상세와 이력',
      )
    }
    await screenshot('connected-live-local-only.png')
    await navigate('/')
    await waitFor("document.querySelector('.connected-dashboard')", '실제 Dashboard 발견 장비 요약')
    checks.push('실제 후보 상세/이력 · Dashboard 발견 수와 관제 수 구분 · 능동 탐색/수정/등록 없음')
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await navigate('/connected-devices')
    await waitFor("document.querySelector('.connected-summary-grid')", '실제 모바일 화면')
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
    await waitFor(
      "window.__qaSockets.filter(s=>s.url.endsWith('/ws')&&s.readyState===1).length===1",
      '실환경 단일 소켓',
    )
    checks.push('실환경 390px · 기존 단일 WebSocket · 정보 외부 전송 없음')
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--connected')) {
    const { runConnectedChecks } = await import('./connected-browser-checks.mjs')
    await runConnectedChecks({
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
      setIntercept: (handler) => {
        intercept = handler
      },
    })
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--traffic-live')) {
    const devices = await (await fetch(`${appUrl}/api/devices`)).json()
    const local = devices.find((d) => d.localBinding === 'LOCAL_HOST')
    const gateway = devices.find((d) => d.localBinding === 'PRIMARY_GATEWAY')
    assert.ok(local && gateway, '로컬 관제 등록이 필요합니다')
    await call('Page.addScriptToEvaluateOnNewDocument', {
      source: `window.__qaTraffic=[];const TrafficSocket=window.WebSocket;window.WebSocket=class extends TrafficSocket {constructor(...args){super(...args);this.addEventListener('message',e=>{const f=String(e.data);if(f.includes('destination:/topic/traffic')){try{window.__qaTraffic.push(JSON.parse(f.substring(f.indexOf(String.fromCharCode(10,10))+2).split(String.fromCharCode(0))[0]));window.__qaTraffic=window.__qaTraffic.slice(-100)}catch{}}})}}`,
    })
    await navigate('/')
    await waitFor(
      "document.querySelector('.traffic-readings') && document.querySelector('[aria-label=\"실측 RX TX 그래프\"]')",
      '실제 OS 트래픽 개요와 차트',
    )
    await waitFor(
      `window.__qaTraffic.some(m=>m.deviceId===${local.id}&&m.primaryInterface&&m.dataSource==='LOCAL_OS'&&m.status==='OK')`,
      '실제 OS WebSocket 수신',
      40000,
    )
    await assertDark()
    const sample = await evaluate(
      `window.__qaTraffic.findLast(m=>m.deviceId===${local.id}&&m.primaryInterface&&m.status==='OK')`,
    )
    assert.ok(typeof sample.rxBytes === 'string' && sample.rxMbps >= 0 && sample.txMbps >= 0)
    checks.push('실제 LOCAL_OS 소켓 수신 · 누적 카운터·차트 · 단일 연결')
    await screenshot('traffic-live-local-only.png')
    await navigate(`/devices/${gateway.id}`)
    await waitFor(
      "document.querySelector('.snmp-panel')?.textContent.includes('미설정') && document.querySelector('.traffic-panel')?.textContent.includes('트래픽 데이터 없음')",
      '공유기 SNMP 미설정과 트래픽 미측정 구분',
    )
    assert.equal(await evaluate("document.querySelector('.snmp-actions .primary').disabled"), true)
    assert.ok(
      await evaluate(
        "document.querySelector('.traffic-panel .source-badge').textContent.includes('실측 출처 없음')",
      ),
    )
    checks.push('공유기 Ping 유지 · SNMP 요청 없음 · PC 트래픽 대체 없음')
    await navigate(`/devices/${local.id}`)
    await waitFor("document.querySelector('.traffic-readings')", '실제 PC 상세 트래픽')
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
    await waitFor(
      "window.__qaSockets.filter(s=>s.url.endsWith('/ws')&&s.readyState===1).length===1",
      '단일 소켓 유지',
    )
    checks.push('실제 PC 상세/모바일 · 기존 단일 WebSocket')
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ checks, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--traffic')) {
    const { runTrafficChecks } = await import('./traffic-browser-checks.mjs')
    await runTrafficChecks({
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
      setIntercept: (handler) => {
        intercept = handler
      },
    })
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--discovery-live')) {
    const history = await (await fetch(`${appUrl}/api/discovery/sessions`)).json()
    assert.ok(history.length, '수동 캐시 조회 이력이 필요합니다')
    const result = await (await fetch(`${appUrl}/api/discovery/sessions/${history[0].id}`)).json()
    assert.equal(result.mode, 'PASSIVE')
    assert.ok(result.candidates.every((c) => c.method !== 'ICMP' && c.latencyMs === null))
    await navigate(`/discovery?session=${result.id}`)
    await waitFor(
      `document.querySelectorAll('.discovery-table tbody tr').length === ${result.candidates.length}`,
      '실제 수동 관측 행과 UI 일치',
    )
    await assertDark()
    checks.push('실제 저장된 수동 관측과 화면 일치 · 캐시 의미 표시 · GET 전용')
    await screenshot('discovery-live-local-only.png')
    await navigate(`/discovery?session=${result.id}`)
    await waitFor(
      `document.querySelectorAll('.discovery-table tbody tr').length === ${result.candidates.length}`,
      '새로고침 후 실제 이력 복원',
    )
    await waitFor(
      "window.__qaSockets.filter(s => s.url.endsWith('/ws') && s.readyState === 1).length === 1",
      '실서버 단일 소켓 유지',
    )
    checks.push('새로고침 후 이력 복원 · 기존 실서버 단일 WebSocket')
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ checks, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--discovery')) {
    const { runDiscoveryChecks } = await import('./discovery-browser-checks.mjs')
    await runDiscoveryChecks({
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
      setIntercept: (handler) => {
        intercept = handler
      },
    })
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--live-network')) {
    const devices = await (await fetch(`${appUrl}/api/devices`)).json()
    const local = devices.find((d) => d.localBinding === 'LOCAL_HOST')
    const gateway = devices.find((d) => d.localBinding === 'PRIMARY_GATEWAY')
    assert.ok(local && gateway, '실제 로컬 관제 대상 연결이 필요합니다')
    assert.equal(local.type, 'COMPUTER')
    assert.equal(local.collectionMode, 'LOCAL_INTERFACE')
    assert.equal(gateway.type, 'ROUTER')
    assert.ok(devices.every((d) => d.dataSource === 'REAL' && d.collectionMode !== 'SIMULATION'))
    assert.ok(
      devices.every(
        (d) =>
          !['Core Switch', 'Access Switch', 'Main Router', 'Monitoring Server'].includes(d.name),
      ),
    )
    await navigate('/')
    await waitFor(
      `document.querySelectorAll('.topology-device').length === ${devices.length} && document.querySelector('.connection.connected')`,
      '실제 장비 토폴로지와 연결',
    )
    await waitFor(
      "window.__qaMetrics.some(m => m.dataSource === 'PING') && window.__qaMetrics.some(m => m.dataSource === 'LOCAL_INTERFACE')",
      '두 실제 수집 방식의 WebSocket 수신',
      45000,
    )
    const frames = await evaluate('window.__qaMetrics')
    const pc = frames.findLast((m) => m.dataSource === 'LOCAL_INTERFACE')
    const router = frames.findLast((m) => m.dataSource === 'PING' && m.deviceId === gateway.id)
    assert.ok(pc.reachable && router.reachable, '실제 인터페이스·공유기 Ping 응답 확인')
    assert.equal(pc.latencyMs, null)
    assert.equal(pc.packetLossPercent, null)
    assert.ok(router.latencyMs >= 0 && router.packetLossPercent >= 0)
    assert.ok(
      frames.every((m) =>
        [m.cpuPercent, m.memoryPercent, m.networkInMbps, m.networkOutMbps].every((v) => v === null),
      ),
    )
    await assertDark()
    checks.push('실제 장비만 조회 · 공유기 Ping/PC 인터페이스 WebSocket 수신 · 가상 메트릭 없음')
    await evaluate(
      `[...document.querySelectorAll('.topology-node-button')].find(b => b.textContent.includes(${JSON.stringify(local.name)})).click()`,
    )
    await waitFor(
      "document.querySelector('.device-inspector .source-badge')?.textContent.includes('인터페이스') && document.querySelector('.local-interface-history')",
      '로컬 노드와 관측 이력 연동',
    )
    await screenshot('live-network-desktop-local-only.png')
    await navigate(`/devices/${local.id}`)
    await waitFor(
      "document.querySelector('.local-interface-history .data-table tbody tr')",
      'PC 상세 실제 관측',
    )
    assert.equal(
      await evaluate("document.querySelectorAll('.ping-chart, .detail-metrics').length"),
      0,
      '자기 Ping/가상 CPU·메모리 그래프 없음 · 별도 실측 트래픽은 허용',
    )
    checks.push('토폴로지 PC 선택 · 실제 인터페이스 상세 이력 · Ping 미지원 표시')
    await navigate(`/devices/${gateway.id}`)
    await waitFor(
      "document.querySelector('.quality-grid strong') && document.querySelector('.recharts-surface')",
      '공유기 실제 Ping 품질과 그래프',
    )
    assert.equal(await evaluate("document.querySelectorAll('.detail-metrics').length"), 0)
    checks.push('공유기 상세 품질·Ping 그래프 · 가상 CPU/Memory 카드 없음')
    await navigate('/devices')
    await clickText('장비 등록')
    await waitFor("document.querySelector('dialog[open]')", '실제 장비 등록 폼')
    await delay(300)
    assert.equal(
      await evaluate("document.querySelectorAll('dialog option[value=SIMULATION]').length"),
      0,
    )
    await clickText('취소')
    const alerts = await (await fetch(`${appUrl}/api/alerts`)).json()
    assert.ok(alerts.every((e) => devices.some((d) => d.id === e.deviceId)))
    checks.push('운영 폼의 시뮬레이션 제외 · 샘플 Alert 제외')
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await navigate('/')
    await waitFor(
      "document.querySelector('.local-network-facts dd') && document.querySelector('.topology-device')",
      '모바일 실제 관제',
    )
    assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'))
    await screenshot('live-network-mobile-local-only.png')
    checks.push('390px 실제 관제 화면 가로 넘침 없음')
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--diagnostics-live')) {
    const sessions = await (await fetch(`${appUrl}/api/diagnostics`)).json()
    assert.ok(sessions.length > 0, '조회할 진단 이력이 필요합니다')
    const id = sessions.find((s) => s.state !== 'RUNNING')?.id
    assert.ok(id, '완료되거나 중단된 진단이 필요합니다')
    const saved = await (await fetch(`${appUrl}/api/diagnostics/${id}`)).json()
    await navigate(`/diagnostics?session=${id}`)
    await waitFor(
      `document.querySelectorAll('.diagnostic-result').length === ${saved.checks.length}`,
      '실제 저장 진단 결과 렌더링',
    )
    await assertDark()
    assert.equal(
      await evaluate("document.querySelectorAll('.diagnostic-findings article').length"),
      saved.findings.length,
    )
    assert.ok(
      await evaluate(
        "document.querySelector('.diagnostic-progress .eyebrow').textContent.includes('SESSION #" +
          id +
          "')",
      ),
    )
    await navigate(`/diagnostics?session=${id}`)
    await waitFor(
      `document.querySelectorAll('.diagnostic-result').length === ${saved.checks.length}`,
      '새로고침 후 저장 이력 복원',
    )
    const restored = await (await fetch(`${appUrl}/api/diagnostics/${id}`)).json()
    assert.deepEqual(restored, saved, '읽기 전용 화면 검증 중 저장 내용 보존')
    await screenshot('diagnostics-live-local-only.png')
    assert.deepEqual(errors, [])
    console.log(
      JSON.stringify(
        {
          checks: ['실제 REST 검사 결과·분석 UI 일치', '새로고침 후 이력 복원 · 쓰기 요청 없음'],
          screenshots: output,
          javascriptErrors: errors,
        },
        null,
        2,
      ),
    )
  } else if (process.argv.includes('--diagnostics')) {
    const types = ['INTERFACES', 'GATEWAY', 'EXTERNAL_TCP', 'EXTERNAL_ICMP', 'DNS', 'MONITORING']
    const stamp = new Date(Date.now() - 60000).toISOString()
    const result = (id, state = 'COMPLETED') => ({
      id,
      version: state === 'RUNNING' ? 1 : 12,
      startedAt: stamp,
      completedAt: state === 'RUNNING' ? null : stamp,
      deadlineAt: new Date(Date.now() + 20000).toISOString(),
      state,
      overallStatus: state === 'RUNNING' ? null : 'ATTENTION',
      targetScope: 'BACKEND_HOST_IPV4',
      summary:
        state === 'RUNNING'
          ? '수동 진단을 실행하고 있습니다.'
          : '확인이 필요한 관측 결과가 있습니다.',
      currentCheck: state === 'RUNNING' ? 'GATEWAY' : null,
      checkStartedAt: state === 'RUNNING' ? stamp : null,
      checks: types.slice(0, state === 'RUNNING' ? 1 : 6).map((checkType, index) => ({
        checkType,
        target: index === 2 ? '1.1.1.1:443' : 'Mock target',
        status: ['PASS', 'FAIL', 'PASS', 'SKIPPED', 'UNKNOWN', 'SKIPPED'][index],
        latencyMs: index === 2 ? 8 : null,
        message: index === 1 ? '게이트웨이 ICMP 응답을 받지 못했습니다.' : 'Mock 관측 결과',
        errorCode: index === 4 ? 'CHECK_TIMEOUT' : null,
        details: 'Mock 검사입니다. 실제 외부 통신 없음. ICMP 정책 및 DNS 캐시를 확인하세요.',
        startedAt: stamp,
        completedAt: stamp,
      })),
      findings:
        state === 'RUNNING'
          ? []
          : [
              {
                category: 'MIXED_EVIDENCE',
                description: 'ICMP 제한 가능성, 고장을 확정하지 않습니다.',
                evidence: '게이트웨이 Ping 실패 · 외부 TCP 성공',
                recommendation: '게이트웨이 ICMP 정책을 확인하세요.',
              },
            ],
    })
    let launchedAt = 0
    let posts = 0
    let failReads = false
    let noHistory = true
    intercept = async ({ requestId, request }) => {
      const path = new URL(request.url).pathname
      let code = 200
      let body
      if (failReads && request.method === 'GET') {
        code = 503
        body = { message: 'Mock 진단 조회 오류' }
      } else if (path.endsWith('/config'))
        body = {
          targetScope: 'BACKEND_HOST_IPV4',
          externalIp: '1.1.1.1',
          externalPort: 443,
          dnsName: 'example.com',
          externalIcmp: false,
          checkTimeoutMs: 4000,
          totalTimeoutMs: 20000,
          cooldownMs: 1000,
        }
      else if (request.method === 'POST') {
        assert.deepEqual(JSON.parse(request.postData), { approved: true })
        posts++
        launchedAt = Date.now()
        code = 202
        body = result(3, 'RUNNING')
      } else if (/\/\d+$/.test(path))
        body = result(
          Number(path.split('/').at(-1)),
          path.endsWith('/3') && Date.now() - launchedAt < 2500 ? 'RUNNING' : 'COMPLETED',
        )
      else
        body = noHistory
          ? []
          : [
              ...(launchedAt
                ? [result(3, Date.now() - launchedAt < 2500 ? 'RUNNING' : 'COMPLETED')]
                : []),
              result(2),
              result(1),
            ].map((s) => ({ ...s, checks: [], findings: [] }))
      await call('Fetch.fulfillRequest', {
        requestId,
        responseCode: code,
        responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify(body)).toString('base64'),
      })
    }
    await call('Fetch.enable', {
      patterns: [{ urlPattern: '*://*/api/diagnostics*', requestStage: 'Request' }],
    })
    await navigate('/diagnostics')
    await waitFor(
      "document.body.textContent.includes('아직 진단 이력이 없습니다')",
      '진단 이력 빈 상태',
    )
    checks.push('처음 실행 시 빈 이력과 검사 범위 안내')
    noHistory = false
    await evaluate('document.querySelector(\'[aria-label="진단 이력 새로고침"]\').click()')
    await waitFor(
      "document.querySelectorAll('.diagnostic-result').length === 6",
      '이력의 모든 성공·실패·확인 불가·생략 결과',
    )
    await assertDark()
    assert.ok(
      await evaluate(
        "document.body.textContent.includes('이 브라우저의 PC나 등록 장비 내부 설정을 검사하는 기능이 아닙니다')",
      ),
    )
    assert.equal(
      await evaluate("document.querySelector('.diagnostic-start button').disabled"),
      true,
      '외부 연결 안내 확인 전 실행 차단',
    )
    checks.push('검사 범위·대상 안내 · 명시적 확인 전 실행 차단')
    await evaluate("document.querySelector('.diagnostic-consent input').click()")
    await clickText('진단 시작')
    await waitFor(
      "document.querySelector('.diagnostic-steps [aria-current=\"step\"]')?.textContent.includes('게이트웨이')",
      '검사 진행 단계 표시',
    )
    assert.equal(
      await evaluate("document.querySelector('.diagnostic-start button').disabled"),
      true,
    )
    await waitFor(
      "document.querySelectorAll('.diagnostic-result').length === 6 && document.querySelector('.diagnostic-progress h2')?.textContent === '점검 필요'",
      '자동 폴링 완료',
    )
    assert.equal(posts, 1)
    checks.push('진단 시작 POST 1회 · 중복 실행 차단 · 검사 진행/완료 자동 반영')
    await evaluate("document.querySelector('.diagnostic-result details summary').click()")
    assert.ok(await evaluate("document.querySelector('.diagnostic-result details').open"))
    assert.ok(
      await evaluate(
        "document.querySelector('.diagnostic-findings').textContent.includes('고장을 확정하지 않습니다')",
      ),
    )
    await screenshot('diagnostics-desktop.png')
    await evaluate("document.querySelector('.diagnostic-history li:last-child button').focus()")
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      text: '\r',
      unmodifiedText: '\r',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    })
    await call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    })
    await waitFor(
      "location.search.includes('session=1') && document.querySelector('.diagnostic-progress .eyebrow')?.textContent === 'SESSION #1'",
      '키보드로 과거 이력 선택',
    )
    checks.push('실측 결과와 원인 후보 분리 · 상세 펼치기 · 키보드 이력 선택')
    failReads = true
    await evaluate('document.querySelector(\'[aria-label="진단 이력 새로고침"]\').click()')
    await waitFor("document.body.textContent.includes('Mock 진단 조회 오류')", 'API 오류 표시')
    assert.equal(posts, 1, '조회 실패 시 POST 자동 재전송 금지')
    failReads = false
    await evaluate('document.querySelector(\'[aria-label="진단 이력 새로고침"]\').click()')
    await waitFor("!document.body.textContent.includes('Mock 진단 조회 오류')", '오류 복구')
    checks.push('API 오류·이력 유지·조회 복구 · POST 자동 재전송 없음')
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await navigate('/diagnostics?session=3')
    await waitFor("document.querySelectorAll('.diagnostic-result').length === 6", '모바일 진단')
    assert.ok(
      await evaluate('document.documentElement.scrollWidth <= innerWidth + 1'),
      '모바일 가로 넘침',
    )
    await screenshot('diagnostics-mobile.png')
    checks.push('390px 다크 테마 반응형 · 기존 단일 WebSocket 유지')
    await navigate('/')
    await waitFor(
      "document.querySelector('.diagnostic-summary a')?.href.includes('/diagnostics?session=3')",
      '대시보드 최근 진단 연동',
    )
    await waitFor(
      "window.__qaSockets.filter(s => s.url.endsWith('/ws') && s.readyState === 1).length === 1",
      '기존 관제 소켓 하나만 연결',
    )
    assert.deepEqual(errors, [])
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--resilience')) {
    const inventory = await (await fetch(`${appUrl}/api/devices`)).json()
    assert.ok(Array.isArray(inventory) && inventory.length > 0, '읽기 검증할 장비가 필요합니다')
    await navigate('/')
    await waitFor(
      `document.querySelectorAll('.topology-device').length === ${inventory.length} && document.querySelector('.connection.connected')`,
      '기존 장비 및 소켓 초기 동기화',
    )
    await evaluate(
      'window.__qaNativeNow = Date.now; Date.now = () => window.__qaNativeNow() + 45000',
    )
    await waitFor(
      "document.querySelector('.device-inspector .freshness-stale')",
      '연결 중 표본 노후화 표시',
    )
    assert.ok(await evaluate("document.querySelector('.connection.connected') !== null"))
    checks.push('소켓 연결과 별개인 측정 데이터 노후화 표시 (시계 주입 테스트)')
    await evaluate(
      'Date.now = window.__qaNativeNow; document.querySelector(\'button[aria-label="데이터 새로고침"]\').click()',
    )
    await waitFor(
      "document.querySelector('.device-inspector .freshness-fresh')",
      '표본 시간 복원 및 REST 동기화',
    )
    const syncBefore = await evaluate("document.querySelector('.stream-timestamps').textContent")
    console.log('RESILIENCE_READY_FOR_RESTART')
    await waitFor(
      "document.querySelector('.connection')?.textContent.includes('재연결')",
      '검증용 백엔드 중단 감지',
      90000,
    )
    assert.equal(
      await evaluate("document.querySelectorAll('.topology-device').length"),
      inventory.length,
      '중단 중 마지막 관측값 유지',
    )
    console.log('RESILIENCE_DISCONNECTED')
    await waitFor(
      `document.querySelector('.connection.connected') && document.querySelectorAll('.topology-device').length === ${inventory.length} && document.querySelector('.stream-timestamps').textContent !== ${JSON.stringify(syncBefore)}`,
      '서버 재시작 후 소켓·장비 복원',
      90000,
    )
    const restored = await (await fetch(`${appUrl}/api/devices`)).json()
    assert.deepEqual(
      restored.map((device) => device.id),
      inventory.map((device) => device.id),
      'PostgreSQL 장비 보존',
    )
    assert.equal(
      await evaluate(
        "window.__qaSockets.filter(socket => socket.url.endsWith('/ws') && socket.readyState === 1).length",
      ),
      1,
      '재시작 후 중복 소켓 방지',
    )
    assert.deepEqual(errors, [])
    checks.push('실제 검증 서버 종료·재시작 · PostgreSQL 장비 유지 · 단일 소켓 재연결')
    await screenshot('server-restart-restored.png')
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  } else if (process.argv.includes('--inspect-mobile')) {
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await navigate('/')
    await delay(1500)
    console.log(
      JSON.stringify(
        await evaluate(
          `({ width: innerWidth, visualWidth: visualViewport.width, screen: screen.width, meta: document.querySelector('meta[name=viewport]').content, elements: [...document.querySelectorAll('body *')].map(el => ({ tag: el.tagName, class: el.getAttribute('class'), width: Math.round(el.getBoundingClientRect().width), right: Math.round(el.getBoundingClientRect().right) })).filter(el => el.right > 391).slice(0, 30) })`,
        ),
        null,
        2,
      ),
    )
    await screenshot('inspect-mobile.png')
  } else {
    await assertFixtureBackend(apiUrl, appUrl)
    const existing = await (await fetch(`${apiUrl}/devices`)).json()
    assert.ok(
      Array.isArray(existing) && existing.length === 0,
      '빈 메모리 DB에서만 브라우저 테스트를 실행할 수 있습니다. demo를 재시작하세요.',
    )
    await navigate('/')
    await waitFor(
      "document.querySelector('.topology-canvas')?.textContent.includes('등록된 장비가 없습니다')",
      '빈 토폴로지',
    )
    await evaluate("localStorage.setItem('netwatch.topology.v1', '{broken')")
    await navigate('/')
    await waitFor(
      "document.querySelector('.topology-canvas')?.textContent.includes('등록된 장비가 없습니다')",
      '손상된 저장값 복구',
    )
    checks.push('빈 토폴로지 · 손상된 브라우저 저장값 처리')
    const fixtures = [
      ['HQ Gateway', '127.0.0.1', 'PING', 'NORMAL', 'ROUTER'],
      ['Application Server', '192.0.2.11', 'SIMULATION', 'NORMAL', 'SERVER'],
      ['Core Switch', '192.0.2.12', 'SIMULATION', 'WARNING', 'SWITCH'],
      ['Backup Server', '192.0.2.13', 'SIMULATION', 'CRITICAL', 'SERVER'],
      ['Access Switch', '192.0.2.14', 'SIMULATION', 'DOWN', 'SWITCH'],
    ]
    for (const [name, ipAddress, collectionMode, simulationScenario, type] of fixtures) {
      const response = await fetch(`${apiUrl}/devices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          ipAddress,
          collectionMode,
          simulationScenario,
          type,
          hostname: name.toLowerCase().replaceAll(' ', '-'),
          snmpEnabled: false,
        }),
      })
      assert.equal(response.status, 201)
    }
    await navigate('/')
    await waitFor(
      "document.body.textContent.includes('HQ Gateway') && document.body.textContent.includes('실시간 연결됨')",
      '대시보드와 WebSocket',
    )
    checks.push('대시보드 초기 조회 및 WebSocket 연결')
    await assertDark()
    await waitFor(
      "document.querySelectorAll('.topology-device').length === 5",
      '장비 토폴로지 렌더링',
    )
    assert.equal(
      await evaluate("document.querySelectorAll('.react-flow__edge').length"),
      0,
      '실제 연결을 추측하지 않아야 합니다',
    )
    const initialViewport = await evaluate(
      "document.querySelector('.react-flow__viewport').style.transform",
    )
    await evaluate('document.querySelector(\'button[aria-label="토폴로지 확대"]\').click()')
    await waitFor(
      `document.querySelector('.react-flow__viewport').style.transform !== ${JSON.stringify(initialViewport)}`,
      '확대 컨트롤',
    )
    await evaluate('document.querySelector(\'button[aria-label="전체 장비 보기"]\').click()')
    await delay(400)
    const topologyDevices = await (await fetch(`${apiUrl}/devices`)).json()
    const gateway = topologyDevices.find((device) => device.name === 'HQ Gateway')
    const application = topologyDevices.find((device) => device.name === 'Application Server')
    await evaluate(
      "[...document.querySelectorAll('.topology-node-button')].find(button => button.textContent.includes('Application Server')).focus()",
    )
    await call('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key: 'Enter',
      code: 'Enter',
      text: '\r',
      unmodifiedText: '\r',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    })
    await call('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: 'Enter',
      code: 'Enter',
      windowsVirtualKeyCode: 13,
      nativeVirtualKeyCode: 13,
    })
    await waitFor(
      `document.querySelector('.device-inspector h3')?.textContent === 'Application Server' && document.querySelector('.device-select select')?.value === '${application.id}'`,
      '키보드 장비 선택과 차트 연동',
    )
    checks.push('토폴로지 노드 · 키보드 선택 · 진단과 차트 동기화')
    await clickText('연결 편집')
    await setField('select[aria-label="연결 시작 장비"]', `${gateway.id}@${gateway.ipAddress}`)
    await setField(
      'select[aria-label="연결 도착 장비"]',
      `${application.id}@${application.ipAddress}`,
    )
    await clickText('연결 추가')
    await waitFor("document.querySelectorAll('.react-flow__edge').length === 1", '사용자 연결 추가')
    await clickText('연결 추가')
    assert.equal(
      await evaluate("document.querySelectorAll('.react-flow__edge').length"),
      1,
      '중복 연결 차단',
    )
    await clickText('연결 편집 완료')
    const grip = await evaluate(
      `(() => { const node = [...document.querySelectorAll('.topology-node-button')].find(button => button.textContent.includes('Application Server')).closest('.topology-device'); const rect = node.querySelector('.topology-drag-grip').getBoundingClientRect(); return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } })()`,
    )
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...grip })
    await call('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      ...grip,
      button: 'left',
      clickCount: 1,
    })
    await call('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: grip.x - 60,
      y: grip.y + 40,
      button: 'left',
      buttons: 1,
    })
    await call('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: grip.x - 60,
      y: grip.y + 40,
      button: 'left',
      clickCount: 1,
    })
    await waitFor(
      `JSON.parse(localStorage.getItem('netwatch.topology.v1')).positions['${application.id}@${application.ipAddress}'] !== undefined`,
      '드래그 배치 저장',
    )
    const savedPosition = await evaluate(
      `JSON.parse(localStorage.getItem('netwatch.topology.v1')).positions['${application.id}@${application.ipAddress}']`,
    )
    await navigate('/')
    await waitFor(
      "document.querySelectorAll('.react-flow__edge').length === 1",
      '새로고침 연결 복원',
    )
    assert.deepEqual(
      await evaluate(
        `JSON.parse(localStorage.getItem('netwatch.topology.v1')).positions['${application.id}@${application.ipAddress}']`,
      ),
      savedPosition,
    )
    const restoredTransform = await evaluate(
      `[...document.querySelectorAll('.react-flow__node')].find(node => node.dataset.id === '${application.id}@${application.ipAddress}').style.transform`,
    )
    assert.ok(
      restoredTransform.includes(`${savedPosition.x}px`) &&
        restoredTransform.includes(`${savedPosition.y}px`),
      '저장된 배치가 화면 노드에 복원되어야 합니다',
    )
    await screenshot('topology-connections-desktop.png')
    checks.push('확대 · 전체 보기 · 수동 연결 · 중복 차단 · 노드 드래그 · 새로고침 복원')
    await clickText('연결 편집')
    await clickText('연결 제거')
    await waitFor("document.querySelectorAll('.react-flow__edge').length === 0", '연결 제거')
    await clickText('연결 편집 완료')
    await evaluate(
      "[...document.querySelectorAll('.topology-node-button')].find(button => button.textContent.includes('Application Server')).click()",
    )
    const criticalResponse = await fetch(`${apiUrl}/devices/${application.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...application, simulationScenario: 'CRITICAL' }),
    })
    assert.equal(criticalResponse.status, 200)
    await waitFor(
      "[...document.querySelectorAll('.topology-device.tone-critical')].some(node => node.textContent.includes('Application Server')) && document.querySelector('.device-inspector .status-critical')",
      'WebSocket 토폴로지 및 진단 상태 동기화',
    )
    checks.push('연결 제거 · WebSocket 장애 상태의 노드와 진단 반영')
    await navigate(`/devices/${gateway.id}`)
    await waitFor(
      "document.querySelector('.quality-grid')?.textContent.includes('응답 성공률') && document.querySelector('.measurement-status .freshness-fresh')",
      '실제 Ping 품질과 측정 시각',
    )
    const quality = await (await fetch(`${apiUrl}/devices/${gateway.id}/quality?minutes=15`)).json()
    assert.ok(
      quality.sampleCount > 0 && quality.successCount > 0 && quality.collectionErrorCount === 0,
      '실제 loopback Ping 표본 기반 통계',
    )
    await setField('select[aria-label="품질 측정 기간"]', '5')
    await waitFor("document.querySelector('.quality-grid') !== null", '품질 기간 변경')
    assert.equal((await fetch(`${apiUrl}/devices/${gateway.id}/quality?minutes=0`)).status, 400)
    assert.equal((await fetch(`${apiUrl}/devices/999999/quality`)).status, 404)
    checks.push('실제 loopback Ping · 기간별 품질 통계 · 빈값 및 API 검증')
    await assertDark()
    assert.equal(
      await evaluate("document.querySelectorAll('.detail-metrics').length"),
      0,
      '실제 Ping 화면에 가상 성능 카드를 표시하지 않아야 합니다',
    )
    await screenshot('ping-detail-desktop.png')
    await navigate('/devices')
    await assertDark()
    await setField('select[aria-label="장비 정렬"]', 'ip')
    await waitFor(
      "document.querySelector('.data-table tbody tr')?.textContent.includes('127.0.0.1')",
      'IP 숫자순 정렬',
    )
    await screenshot('devices-desktop.png')
    await clickText('장비 등록')
    await waitFor("document.querySelector('dialog[open]') !== null", '등록 모달')
    await screenshot('device-form-desktop.png')
    await setField('dialog input[placeholder="예: 사무실 코어 스위치"]', 'Browser QA')
    await setField('dialog input[placeholder="192.168.0.1"]', '192.0.2.99')
    await setField('dialog select:nth-of-type(1)', 'SERVER')
    await evaluate(
      "(() => { const field = [...document.querySelectorAll('dialog select')][1]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, 'SIMULATION'); field.dispatchEvent(new Event('change', { bubbles: true })) })()",
    )
    await evaluate(
      "document.querySelector('dialog button[type=submit], dialog button:not([type])').click()",
    )
    await waitFor(
      "!document.querySelector('dialog[open]') && document.body.textContent.includes('Browser QA')",
      '장비 등록 완료',
    )
    checks.push('브라우저 장비 등록')
    await setField('input[aria-label="장비명 또는 IP 주소 검색"]', 'Browser QA')
    await waitFor("document.querySelectorAll('.data-table tbody tr').length === 1", '장비 검색')
    await clickText('수정')
    await setField('dialog input[placeholder="예: 사무실 코어 스위치"]', 'Browser QA 수정')
    await evaluate(
      "(() => { const field = [...document.querySelectorAll('dialog select')][2]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, 'CRITICAL'); field.dispatchEvent(new Event('change', { bubbles: true })) })()",
    )
    await clickText('변경사항 저장')
    await waitFor(
      "!document.querySelector('dialog[open]') && document.querySelector('.data-table tbody').textContent.includes('심각')",
      '수정과 실시간 성능 상태 반영',
    )
    checks.push('검색 · 장비 수정 · 시나리오 변경 실시간 반영')
    await evaluate("document.querySelector('.device-name a').click()")
    await waitFor(
      "document.querySelector('h1')?.textContent.includes('Browser QA 수정') && document.querySelectorAll('.recharts-surface').length >= 2",
      '상세 차트',
    )
    assert.ok(await evaluate("document.body.textContent.includes('실제 측정값이 아닙니다')"))
    await screenshot('device-detail-desktop.png')
    checks.push('장비 상세 그래프 및 시뮬레이션 구분')
    await assertDark()
    await navigate('/alerts')
    await waitFor(
      "document.querySelector('.event-table')?.textContent.includes('CPU')",
      '실시간 Alert 표시',
    )
    await assertDark()
    await screenshot('alerts-desktop.png')
    await setField('select[aria-label="심각도 필터"]', 'CRITICAL')
    await waitFor(
      "[...document.querySelectorAll('.event-table tbody tr')].every(row => !row.querySelector('.severity-warning'))",
      '심각도 필터',
    )
    checks.push('Alert 조회 및 심각도 필터')
    await navigate('/')
    await waitFor(
      "document.querySelector('.topology-live.is-live') !== null",
      '토폴로지 실시간 표시',
    )
    assert.equal(
      await evaluate(
        "window.__qaSockets.filter(s => s.url.endsWith('/ws') && s.readyState === 1).length",
      ),
      1,
      '앱 WebSocket은 하나만 유지해야 합니다',
    )
    await evaluate(
      "window.__qaStates = []; window.__qaSocketCount = window.__qaSockets.length; new MutationObserver(() => window.__qaStates.push(document.querySelector('.connection').textContent)).observe(document.querySelector('.connection'), { subtree: true, childList: true, characterData: true }); window.__qaSockets.findLast(s => s.url.endsWith('/ws') && s.readyState === 1).close(1000, 'qa reconnect')",
    )
    await waitFor("window.__qaStates.some(text => text.includes('재연결'))", '연결 종료 표시')
    assert.ok(
      await evaluate(
        "document.querySelector('.topology-live')?.textContent.includes('마지막 수신 상태')",
      ),
      '연결 중단 시 오래된 상태를 표시해야 합니다',
    )
    await waitFor(
      "document.querySelector('.connection')?.textContent.includes('연결됨') && window.__qaSockets.length > window.__qaSocketCount",
      '자동 재연결',
    )
    checks.push('연결 종료 표시 · 자동 재연결 · REST 재동기화')
    await evaluate(
      `window.__qaSockets.findLast(s => s.url.endsWith('/ws') && s.readyState === 1).dispatchEvent(new MessageEvent('message', { data: 'MESSAGE\\nsubscription:sub-1\\ndestination:/topic/metrics\\nmessage-id:qa-invalid\\n\\n{invalid\\0' }))`,
    )
    await waitFor(
      "document.body.textContent.includes('올바르지 않은 실시간 메시지')",
      '잘못된 메시지 처리',
    )
    checks.push('잘못된 WebSocket JSON 제외')
    await navigate('/')
    const list = await (await fetch(`${apiUrl}/devices`)).json()
    const selected = list.find((d) => d.name === 'Application Server')
    await setField('.device-select select', String(selected.id))
    await waitFor("document.querySelectorAll('.recharts-surface').length >= 3", '실시간 그래프')
    await screenshot('dashboard-desktop.png')
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    })
    await call('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
    await navigate('/')
    await waitFor("document.querySelector('.device-select select') !== null", '모바일 데이터 로딩')
    await setField('.device-select select', String(selected.id))
    assert.equal(await evaluate('window.innerWidth'), 390, '모바일 뷰포트 너비')
    assert.ok(
      await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'),
      '모바일 전체 화면 가로 넘침',
    )
    await screenshot('dashboard-mobile.png')
    await setField('select[aria-label="토폴로지 장비 선택"]', String(selected.id))
    await waitFor(
      "document.querySelector('.device-inspector h3')?.textContent === 'Application Server'",
      '모바일 토폴로지 장비 선택',
    )
    checks.push('모바일 반응형 레이아웃')
    await navigate('/devices')
    await setField('input[aria-label="장비명 또는 IP 주소 검색"]', 'Browser QA 수정')
    await clickText('삭제')
    await waitFor("document.querySelector('dialog[open]') !== null", '삭제 확인')
    await evaluate("document.querySelector('dialog .button.danger').click()")
    await waitFor(
      "!document.querySelector('dialog[open]') && document.body.textContent.includes('조건에 맞는 장비가 없습니다')",
      '삭제 반영',
    )
    await navigate('/')
    await waitFor(
      "document.querySelectorAll('.topology-device').length === 5 && ![...document.querySelectorAll('.topology-node-button')].some(node => node.textContent.includes('Browser QA'))",
      '삭제 장비의 토폴로지 제거',
    )
    checks.push('삭제 확인 및 목록 제외')
    assert.deepEqual(errors, [], '브라우저 JavaScript 오류')
    console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  }
  await call('Browser.close').catch(() => {})
} catch (error) {
  console.error(
    JSON.stringify({ completed: checks, screenshots: output, javascriptErrors: errors }),
  )
  throw error
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: 99999, method: 'Browser.close' }))
    await delay(200)
  }
  socket?.close()
  if (browser.exitCode === null) browser.kill()
}
