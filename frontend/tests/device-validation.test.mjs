import test from 'node:test'
import assert from 'node:assert/strict'
import { isIPv4 } from '../src/utils/deviceValidation.ts'

test('IPv4 형식과 명령 삽입 문자열을 검증한다', () => {
  for (const value of ['127.0.0.1', '0.0.0.0', '255.255.255.255']) assert.equal(isIPv4(value), true)
  for (const value of ['256.0.0.1', '01.2.3.4', 'a.b.c.d', '127.0.0.1 & whoami', '1.2.3', ''])
    assert.equal(isIPv4(value), false)
})
