import assert from 'node:assert/strict'

export function isCancelledInterception(error) {
  try {
    const detail = JSON.parse(error.message)
    return detail.code === -32602 && detail.message === 'Invalid InterceptionId.'
  } catch {
    return false
  }
}

export async function assertFixtureBackend(apiUrl, appUrl, request = fetch) {
  for (const base of [apiUrl, `${appUrl}/api`]) {
    const url = new URL(base)
    assert.ok(
      ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname),
      'CRUD 검증은 loopback 전용입니다.',
    )
    const response = await request(`${base}/local-network/mode`, {
      signal: AbortSignal.timeout(5000),
    })
    assert.equal(response.status, 200, '격리 테스트 환경을 확인할 수 없습니다.')
    const mode = await response.json()
    assert.equal(mode.simulationAllowed, true, 'CRUD 검증은 test 프로필/H2에서만 실행하세요.')
  }
}

export function maskPortfolioText(text, labels = []) {
  let result = text
  for (const label of [...labels]
    .filter((v) => typeof v === 'string' && v.length > 2)
    .sort((a, b) => b.length - a.length)) {
    result = result.split(label).join('[로컬 정보 가림]')
  }
  return result
    .replace(/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '[MAC 가림]')
    .replace(
      /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
      '[인터페이스 ID 가림]',
    )
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[IP 가림]')
}
