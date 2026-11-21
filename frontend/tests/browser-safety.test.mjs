import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  assertFixtureBackend,
  maskPortfolioText,
  isCancelledInterception,
} from '../scripts/browser-safety.mjs'

test('취소된 CDP 요청만 만료 처리하고 다른 브라우저 오류는 숨기지 않는다', () => {
  assert.equal(
    isCancelledInterception(new Error('{"code":-32602,"message":"Invalid InterceptionId."}')),
    true,
  )
  assert.equal(
    isCancelledInterception(new Error('{"code":-32602,"message":"Invalid parameters"}')),
    false,
  )
  assert.equal(isCancelledInterception(new Error('TypeError: failed to fetch')), false)
})

test('빈 운영 DB에서도 CRUD 검증을 차단하고 UI 프록시까지 확인한다', async () => {
  let requests = 0
  const fixture = async () => {
    requests++
    return { status: 200, json: async () => ({ simulationAllowed: true }) }
  }
  await assertFixtureBackend('http://127.0.0.1:18080/api', 'http://127.0.0.1:5186', fixture)
  assert.equal(requests, 2)
  await assert.rejects(
    assertFixtureBackend('http://127.0.0.1:18080/api', 'http://127.0.0.1:5186', async () => ({
      status: 200,
      json: async () => ({ simulationAllowed: false }),
    })),
  )
  await assert.rejects(
    assertFixtureBackend('http://192.0.2.1/api', 'http://127.0.0.1:5186', fixture),
  )
})
test('포트폴리오 표시는 IP·MAC·인터페이스 식별자·사용자 이름을 가린다', () => {
  const input =
    '내 PC 192.0.2.4/24 203.0.113.1 02-AA-BB-CC-DD-EE 12345678-1234-1234-1234-123456789abc'
  const output = maskPortfolioText(input, ['내 PC'])
  assert.ok(
    !output.includes('내 PC') && !output.includes('192.0.2.4') && !output.includes('203.0.113.1'),
  )
  assert.ok(!output.includes('02-AA') && !output.includes('12345678'))
  assert.equal(maskPortfolioText('RX 12 Mbps · ONLINE'), 'RX 12 Mbps · ONLINE')
  assert.equal(input.includes('192.0.2.4'), true)
})
