import test from 'node:test'
import assert from 'node:assert/strict'
import { changedSections, singleFlightPoll } from '../src/lib/polling.ts'
import { provisioningCapabilities } from '../src/stores/ble_prov/config/deviceConfig.ts'

test('slow polls never overlap across pause, resume or unmount', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let count = 0,
    finish
  const poll = singleFlightPoll(
    () =>
      new Promise((resolve) => {
        count++
        finish = resolve
      }),
    100,
  )
  poll.start()
  t.mock.timers.tick(200)
  poll.stop()
  poll.resume()
  t.mock.timers.tick(2000)
  assert.equal(count, 1)
  finish()
  await Promise.resolve()
  t.mock.timers.tick(111)
  assert.equal(count, 2)
  poll.stop()
  finish()
  await Promise.resolve()
  t.mock.timers.tick(2000)
  assert.equal(count, 2)
})
test('only newer snapshots cause reads, old gateways still refresh', () => {
  assert.deepEqual(
    changedSections({ patterns: 4, playlists: 1, led: 2 }, { patterns: 4, playlists: 2 }, true),
    ['led'],
  )
  assert.deepEqual(changedSections({}, {}, true), [])
  assert.equal(changedSections(undefined, {}, true).length, 4)
})
test('negotiate LAN, certificate and claim separately', () => {
  for (const model of ['TRANQUIL', 'MATRX', 'LANTERN', 'NEMOTO', 'EINK', 'CLOCK', 'OTHER']) {
    assert.equal(provisioningCapabilities(model + '-123', false).hasCrypto, false)
    const caps = provisioningCapabilities(model + '-123', true)
    assert.equal(caps.hasCrypto, !['CLOCK', 'OTHER'].includes(model))
    assert.equal(caps.claimAccount, !['CLOCK', 'OTHER', 'EINK'].includes(model))
  }
})
