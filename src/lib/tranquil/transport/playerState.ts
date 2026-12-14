import type { PlayerState, PlayerModeEnum, PlayerStateEnum } from '../local/types'
import type { components } from '@/types/api'

// Both transports carry the same fields. The LAN protobuf uses numeric enums
// and the gateway sends the corresponding names. Keep the defaults identical.
type Fields = Omit<components['schemas']['TranquilPlayerStateDto'], 'state' | 'mode' | 'at'>
type PlayerReport = Fields & { state: string; mode: string }

export function mapLanPlayer(
  report: Fields & { state: number; mode: number },
  states: Record<number, string>,
  modes: Record<number, string>,
): PlayerState {
  return mapState({ ...report, state: states[report.state], mode: modes[report.mode] })
}

export function mapState(s: PlayerReport): PlayerState {
  const state: PlayerStateEnum =
    s.state === 'PLAYING' ? 'PLAYING' : s.state === 'PAUSED' ? 'PAUSED' : 'STOPPED'
  const mode: PlayerModeEnum =
    s.mode === 'PLAYLIST'
      ? 'PLAYLIST'
      : s.mode === 'PLAYLIST_LOOP'
        ? 'PLAYLIST_LOOP'
        : s.mode === 'PLAYLIST_SHUFFLE'
          ? 'PLAYLIST_SHUFFLE'
          : s.mode === 'RANDOM_LOOP'
            ? 'RANDOM_LOOP'
            : 'SINGLE_PATTERN'
  return {
    state,
    mode,
    current_pattern_uuid: s.currentPatternUuid || undefined,
    current_playlist_uuid: s.currentPlaylistUuid || undefined,
    progress_percent: Number(s.progressPercent ?? 0),
    pattern_index: Number(s.patternIndex ?? 0),
    playlist_size: Number(s.playlistSize ?? 0),
    feed_rate: Number(s.feedRate ?? 0),
    shuffle: !!s.shuffle,
    loop: !!s.loop,
  }
}
