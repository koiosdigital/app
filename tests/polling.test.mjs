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

import { mapLanPlayer, mapState } from '../src/lib/tranquil/transport/playerState.ts'

test('LAN protobuf and cloud reports agree for every player mode and empty IDs', () => {
  const states = ['UNSPECIFIED', 'STOPPED', 'PLAYING', 'PAUSED']
  const modes = [
    'UNSPECIFIED',
    'SINGLE',
    'PLAYLIST',
    'PLAYLIST_LOOP',
    'PLAYLIST_SHUFFLE',
    'RANDOM_LOOP',
  ]
  for (const [state, name] of states.entries()) {
    for (const [mode, label] of modes.entries()) {
      const fields = {
        currentPatternUuid: '',
        currentPlaylistUuid: 'list',
        progressPercent: 13,
        patternIndex: 2,
        playlistSize: 5,
        feedRate: 20,
        shuffle: false,
        loop: true,
      }
      const push = mapLanPlayer({ ...fields, state, mode }, states, modes)
      assert.deepEqual(push, mapState({ ...fields, state: name, mode: label }))
      assert.equal(push.current_pattern_uuid, undefined)
      assert.equal(push.current_playlist_uuid, 'list')
      assert.equal(push.mode, mode <= 1 ? 'SINGLE_PATTERN' : label)
      assert.equal(push.state, state === 0 ? 'STOPPED' : name)
    }
  }
})
