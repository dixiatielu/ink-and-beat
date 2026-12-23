import { loadBuiltInTrack } from './extraSynths';

/** Legacy entry point for the main song and imported demo charts. */
export function synthesizeDemoTrack(sampleRate = 44100): Promise<AudioBuffer> {
  return loadBuiltInTrack('moren', sampleRate);
}
