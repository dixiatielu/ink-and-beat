import { SYNTH_TRACK_SPECS, type SynthTrackId, type ExtraSynthTrackId } from '../chart/tracks';

export * from '../chart/tracks';

// Keep the track IDs used by saved charts. Decode the bundled stereo masters at
// the playback rate requested by the mixer, including when rendering a medley.
export async function loadBuiltInTrack(id: SynthTrackId, sampleRate = 44100): Promise<AudioBuffer> {
  const response = await fetch(`./music/${id}.mp3`);
  if (!response.ok) throw new Error(`无法加载《${SYNTH_TRACK_SPECS[id].title}》 (${response.status})`);
  const sr = Number.isFinite(sampleRate) ? Math.round(Math.max(22050, Math.min(96000, sampleRate))) : 44100;
  return new OfflineAudioContext(2, 1, sr).decodeAudioData(await response.arrayBuffer());
}

export function synthesizeExtraTrack(id: ExtraSynthTrackId, sampleRate = 44100): Promise<AudioBuffer> {
  return loadBuiltInTrack(id, sampleRate);
}

export function renderExtraSynthBuffer(
  ctx: Pick<BaseAudioContext, 'sampleRate'>,
  trackId: ExtraSynthTrackId,
): Promise<AudioBuffer> {
  return loadBuiltInTrack(trackId, ctx.sampleRate);
}
