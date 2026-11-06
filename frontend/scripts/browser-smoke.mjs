// 설치된 Chrome과 표준 DevTools 프로토콜만 사용한다. 운영 DB에는 요청하지 않는다.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const appUrl = process.env.NETWATCH_FRONTEND_URL ?? 'http://127.0.0.1:5173'
const apiUrl = 'http://127.0.0.1:18080/api'
const chromePath = process.env.NETWATCH_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
await access(chromePath)
const output = await mkdtemp(join(tmpdir(), 'netwatch-browser-'))
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const checks = []
const errors = []
const debugPort = 19222
const browser = spawn(chromePath, [
  '--headless=new', '--no-first-run', '--disable-default-apps', '--disable-background-networking',
  '--disable-extensions', '--disable-component-update', '--disable-sync', '--no-default-browser-check',
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${join(output, 'profile')}`, 'about:blank',
], { windowsHide: true, stdio: 'ignore' })
let socket
try {
  let target
  for (let n = 0; n < 50; n++) {
    try { target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json(); break }
    catch { await delay(200) }
  }
  assert.ok(target?.webSocketDebuggerUrl, 'Chrome 디버그 연결 실패')
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject })
  let sequence = 0
  const pending = new Map()
  socket.onmessage = message => {
    const data = JSON.parse(message.data)
    if (data.method === 'Runtime.exceptionThrown') errors.push(data.params.exceptionDetails.exception?.description ?? data.params.exceptionDetails.text)
    if (data.id) { const handlers = pending.get(data.id); pending.delete(data.id); if (data.error) handlers?.reject(new Error(JSON.stringify(data.error))); else handlers?.resolve(data.result) }
  }
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`${method} 시간 초과`)) }, 15000)
    pending.set(id, { resolve: value => { clearTimeout(timeout); resolve(value) }, reject: error => { clearTimeout(timeout); reject(error) } })
    socket.send(JSON.stringify({ id, method, params }))
  })
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    return result.result?.value
  }
  const waitFor = async (expression, description) => {
    for (let n = 0; n < 100; n++) { if (await evaluate(expression)) return; await delay(200) }
    throw new Error(`확인 실패: ${description}`)
  }
  const clickText = text => evaluate(`(() => { const button = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(text)}); if (!button) throw Error('버튼 없음'); button.click() })()`)
  const navigate = async path => { await call('Page.navigate', { url: appUrl + path }); await waitFor("document.querySelector('.page-heading') !== null", path) }
  const screenshot = async name => {
    await delay(400)
    const shot = await call('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
    await writeFile(join(output, name), Buffer.from(shot.data, 'base64'))
  }
  const setField = (selector, value) => evaluate(`(() => { const field = document.querySelector(${JSON.stringify(selector)}); if (!field) throw Error('필드 없음'); Object.getOwnPropertyDescriptor(field.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(value)}); field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })) })()`)

  await call('Page.enable')
  await call('Runtime.enable')
  await call('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false })
  // 테스트 안에서만 소켓을 관찰하여 재연결과 잘못된 프레임 처리를 검증한다.
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.__qaSockets = []; const NativeSocket = window.WebSocket; window.WebSocket = class extends NativeSocket { constructor(...args) { super(...args); window.__qaSockets.push(this) } };` })
  if (process.argv.includes('--inspect-mobile')) {
    await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
    await navigate('/')
    await delay(1500)
    console.log(JSON.stringify(await evaluate(`({ width: innerWidth, visualWidth: visualViewport.width, screen: screen.width, meta: document.querySelector('meta[name=viewport]').content, elements: [...document.querySelectorAll('body *')].map(el => ({ tag: el.tagName, class: el.getAttribute('class'), width: Math.round(el.getBoundingClientRect().width), right: Math.round(el.getBoundingClientRect().right) })).filter(el => el.right > 391).slice(0, 30) })`), null, 2))
    await screenshot('inspect-mobile.png')
  } else {
  const existing = await (await fetch(`${apiUrl}/devices`)).json()
  assert.ok(Array.isArray(existing) && existing.length === 0, '빈 메모리 DB에서만 브라우저 테스트를 실행할 수 있습니다. demo를 재시작하세요.')
  const fixtures = [
    ['HQ Gateway', '127.0.0.1', 'PING', 'NORMAL', 'ROUTER'],
    ['Application Server', '192.0.2.11', 'SIMULATION', 'NORMAL', 'SERVER'],
    ['Core Switch', '192.0.2.12', 'SIMULATION', 'WARNING', 'SWITCH'],
    ['Backup Server', '192.0.2.13', 'SIMULATION', 'CRITICAL', 'SERVER'],
    ['Access Switch', '192.0.2.14', 'SIMULATION', 'DOWN', 'SWITCH'],
  ]
  for (const [name, ipAddress, collectionMode, simulationScenario, type] of fixtures) {
    const response = await fetch(`${apiUrl}/devices`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, ipAddress, collectionMode, simulationScenario, type, hostname: name.toLowerCase().replaceAll(' ', '-'), snmpEnabled: false }) })
    assert.equal(response.status, 201)
  }
  await navigate('/')
  await waitFor("document.body.textContent.includes('HQ Gateway') && document.body.textContent.includes('실시간 연결됨')", '대시보드와 WebSocket')
  checks.push('대시보드 초기 조회 및 WebSocket 연결')
  await navigate('/devices')
  await clickText('장비 등록')
  await waitFor("document.querySelector('dialog[open]') !== null", '등록 모달')
  await setField('dialog input[placeholder="예: 사무실 코어 스위치"]', 'Browser QA')
  await setField('dialog input[placeholder="192.168.0.1"]', '192.0.2.99')
  await setField('dialog select:nth-of-type(1)', 'SERVER')
  // label별 select를 명확히 선택한다.
  await evaluate("(() => { const field = [...document.querySelectorAll('dialog select')][1]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, 'SIMULATION'); field.dispatchEvent(new Event('change', { bubbles: true })) })()")
  await evaluate("document.querySelector('dialog button[type=submit], dialog button:not([type])').click()")
  await waitFor("!document.querySelector('dialog[open]') && document.body.textContent.includes('Browser QA')", '장비 등록 완료')
  checks.push('브라우저 장비 등록')
  await setField('input[aria-label="장비명 또는 IP 주소 검색"]', 'Browser QA')
  await waitFor("document.querySelectorAll('.data-table tbody tr').length === 1", '장비 검색')
  await clickText('수정')
  await setField('dialog input[placeholder="예: 사무실 코어 스위치"]', 'Browser QA 수정')
  await evaluate("(() => { const field = [...document.querySelectorAll('dialog select')][2]; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(field, 'CRITICAL'); field.dispatchEvent(new Event('change', { bubbles: true })) })()")
  await clickText('변경사항 저장')
  await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.data-table tbody').textContent.includes('심각')", '수정과 실시간 성능 상태 반영')
  checks.push('검색 · 장비 수정 · 시나리오 변경 실시간 반영')
  await evaluate("document.querySelector('.device-name a').click()")
  await waitFor("document.querySelector('h1')?.textContent.includes('Browser QA 수정') && document.querySelectorAll('.recharts-surface').length >= 2", '상세 차트')
  assert.ok(await evaluate("document.body.textContent.includes('실제 측정값이 아닙니다')"))
  await screenshot('device-detail-desktop.png')
  checks.push('장비 상세 그래프 및 시뮬레이션 구분')
  await navigate('/alerts')
  await waitFor("document.querySelector('.event-table')?.textContent.includes('CPU')", '실시간 Alert 표시')
  await setField('select[aria-label="심각도 필터"]', 'CRITICAL')
  await waitFor("[...document.querySelectorAll('.event-table tbody tr')].every(row => !row.querySelector('.severity-warning'))", '심각도 필터')
  checks.push('Alert 조회 및 심각도 필터')
  assert.equal(await evaluate("window.__qaSockets.filter(s => s.url.endsWith('/ws') && s.readyState === 1).length"), 1, '앱 WebSocket은 하나만 유지해야 합니다')
  await evaluate("window.__qaStates = []; window.__qaSocketCount = window.__qaSockets.length; new MutationObserver(() => window.__qaStates.push(document.querySelector('.connection').textContent)).observe(document.querySelector('.connection'), { subtree: true, childList: true, characterData: true }); window.__qaSockets.findLast(s => s.url.endsWith('/ws') && s.readyState === 1).close(1000, 'qa reconnect')")
  await waitFor("window.__qaStates.some(text => text.includes('재연결'))", '연결 종료 표시')
  await waitFor("document.querySelector('.connection')?.textContent.includes('연결됨') && window.__qaSockets.length > window.__qaSocketCount", '자동 재연결')
  checks.push('연결 종료 표시 · 자동 재연결 · REST 재동기화')
  await evaluate(`window.__qaSockets.findLast(s => s.url.endsWith('/ws') && s.readyState === 1).dispatchEvent(new MessageEvent('message', { data: 'MESSAGE\\nsubscription:sub-1\\ndestination:/topic/metrics\\nmessage-id:qa-invalid\\n\\n{invalid\\0' }))`)
  await waitFor("document.body.textContent.includes('올바르지 않은 실시간 메시지')", '잘못된 메시지 처리')
  checks.push('잘못된 WebSocket JSON 제외')
  await navigate('/')
  const list = await (await fetch(`${apiUrl}/devices`)).json()
  const selected = list.find(d => d.name === 'Application Server')
  await setField('.device-select select', String(selected.id))
  await waitFor("document.querySelectorAll('.recharts-surface').length >= 3", '실시간 그래프')
  await screenshot('dashboard-desktop.png')
  await call('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await call('Emulation.setPageScaleFactor', { pageScaleFactor: 1 })
  await navigate('/')
  await waitFor("document.querySelector('.device-select select') !== null", '모바일 데이터 로딩')
  await setField('.device-select select', String(selected.id))
  assert.equal(await evaluate('window.innerWidth'), 390, '모바일 뷰포트 너비')
  assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '모바일 전체 화면 가로 넘침')
  await screenshot('dashboard-mobile.png')
  checks.push('모바일 반응형 레이아웃')
  await navigate('/devices')
  await setField('input[aria-label="장비명 또는 IP 주소 검색"]', 'Browser QA 수정')
  await clickText('삭제')
  await waitFor("document.querySelector('dialog[open]') !== null", '삭제 확인')
  await evaluate("document.querySelector('dialog .button.danger').click()")
  await waitFor("!document.querySelector('dialog[open]') && document.body.textContent.includes('조건에 맞는 장비가 없습니다')", '삭제 반영')
  checks.push('삭제 확인 및 목록 제외')
  assert.deepEqual(errors, [], '브라우저 JavaScript 오류')
  console.log(JSON.stringify({ checks, screenshots: output, javascriptErrors: errors }, null, 2))
  }
  await call('Browser.close').catch(() => {})
} finally {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ id: 99999, method: 'Browser.close' }))
    await delay(200)
  }
  socket?.close()
  if (browser.exitCode === null) browser.kill()
}
