export { AudioClock } from './clock';
export { SfxEngine, DEFAULT_SFX_VOLUME } from './sfx';
export type { SfxKind, ExtendedSfxKind } from './sfx';
export { synthesizeDemoTrack } from './demoSynth';
export { synthesizeTutorialTrack } from './tutorialSynth';
export type { TutorialTrackVariant } from './tutorialSynth';
export {
  synthesizeExtraTrack,
  renderExtraSynthBuffer,
  EXTRA_SYNTH_SPECS,
  SYNTH_TRACK_SPECS,
} from './extraSynths';
export type {
  ExtraSynthTrackId,
  SynthTrackId,
  SynthTrackSpec,
  SynthSectionMarker,
} from './extraSynths';
export { analyzeAudioBuffer } from './analyzer';
export type { AudioAnalysis } from './analyzer';
export { StageRecorder } from './recorder';
export type { RecorderState } from './recorder';
export { decodeAudioFile } from './loader';
export type { DecodedAudio } from './loader';
export { AudioManager } from './manager';
export type { MedleyAudioSegment } from './manager';
