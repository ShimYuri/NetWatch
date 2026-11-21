import assert from 'node:assert/strict'
import { maskPortfolioText } from './browser-safety.mjs'

export async function runPortfolioChecks(qa, appUrl, fixture = false) {
  const { call, evaluate, navigate, waitFor, screenshot, checks, errors } = qa
  const read = async (path) => {
    const response = await fetch(`${appUrl}/api${path}`, { signal: AbortSignal.timeout(10000) })
    assert.equal(response.status, 200)
    return response.json()
  }
  const devices = await read('/devices')
  const network = await read('/local-network')
  const connected = await read('/connected-devices')
  const traffic = await read('/traffic/latest')
  const labels = []
  function collect(value) {
    if (Array.isArray(value)) return value.forEach(collect)
    if (!value || typeof value !== 'object') return
    for (const [key, item] of Object.entries(value)) {
      if (
        [
          'name',
          'hostname',
          'userName',
          'observedName',
          'notes',
          'interfaceName',
          'interfaceDescription',
        ].includes(key) &&
        typeof item === 'string'
      )
        labels.push(item)
      else if (typeof item === 'object') collect(item)
    }
  }
  ;[devices, network, connected, traffic].forEach(collect)
  const caption = fixture
    ? '격리 H2 데모 · SIMULATION · 실제 장애 아님'
    : '실제 로컬 관측 · IP/MAC/이름 비공개'
  async function capture(name, selector) {
    if (selector)
      await evaluate(
        `document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'start'})`,
      )
    await evaluate(`(() => {
      window.__portfolioObserver?.disconnect();
      const mask=${maskPortfolioText.toString()}, labels=${JSON.stringify(labels)};
      const redact=()=>{const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node;while((node=walker.nextNode())){if(['SCRIPT','STYLE'].includes(node.parentElement?.tagName))continue;const clean=mask(node.nodeValue,labels);if(clean!==node.nodeValue)node.nodeValue=clean} for(const el of document.querySelectorAll('input,textarea')){if(el.type!=='checkbox')el.value=mask(el.value,labels)}};
      const banner=document.getElementById('portfolio-caption')??document.body.appendChild(Object.assign(document.createElement('div'),{id:'portfolio-caption'}));banner.textContent=${JSON.stringify(caption)};banner.style.cssText='position:fixed;bottom:8px;right:12px;z-index:99999;background:#163b2c;color:#d2f2df;padding:9px 15px;border:1px solid #9bc9ae;font:12px sans-serif';
      redact();window.__portfolioObserver=new MutationObserver(redact);window.__portfolioObserver.observe(document.body,{childList:true,subtree:true,characterData:true});
    })()`)
    assert.equal(
      await evaluate(
        `(${maskPortfolioText.toString()})(document.body.innerText,${JSON.stringify(labels)})===document.body.innerText`,
      ),
      true,
      '캡처 전 표시 식별정보 제거',
    )
    await screenshot(name)
  }
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1100,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await navigate('/')
  await waitFor(
    "document.querySelector('.topology-device') && document.querySelector('.connection.connected')",
    '시연 장비와 실시간 연결',
  )
  await capture(fixture ? 'demo-dashboard.png' : 'dashboard.png')
  if (!fixture) {
    await capture('topology.png', '.topology-panel')
    await waitFor("document.querySelector('.traffic-panel')", '실측 트래픽 화면')
    await capture('traffic.png', '.traffic-panel')
    await navigate('/connected-devices')
    await waitFor("document.querySelector('.connected-table tbody tr')", '누적 관측 목록')
    await capture('connected-devices.png', '.connected-list-heading')
    const sessions = await read('/diagnostics')
    const saved = sessions.find((s) => s.state !== 'RUNNING')
    await navigate(saved ? `/diagnostics?session=${saved.id}` : '/diagnostics')
    await waitFor(
      "document.querySelector('.diagnostic-config') || document.querySelector('.diagnostic-result') || document.querySelector('.diagnostic-start')",
      '진단 화면',
    )
    await capture('diagnostics.png', saved ? '.diagnostic-results' : null)
  }
  await navigate('/alerts')
  await waitFor('document.querySelector(\'[aria-label="발견 후보 알림 연동"]\')', '알림 화면')
  await capture(fixture ? 'demo-alerts.png' : 'alerts.png')
  assert.deepEqual(errors, [])
  checks.push(`${fixture ? '격리 H2' : '실측'} 시연 캡처 · 표시 정보 마스킹 · 서버 쓰기 요청 없음`)
}
