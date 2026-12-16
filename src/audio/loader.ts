export interface DecodedAudio {
  buffer: AudioBuffer;
  durationMs: number;
  name: string;
}

const DECODE_ERROR_MESSAGE =
  '无法解码该音频文件，请确认是有效的 MP3 / WAV / OGG 格式';

export async function decodeAudioFile(
  ctx: AudioContext,
  file: File,
): Promise<DecodedAudio> {
  try {
    const arrayBuffer = await file.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new Error(DECODE_ERROR_MESSAGE);
    }
    const buffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) {
      throw new Error(DECODE_ERROR_MESSAGE);
    }
    return {
      buffer,
      durationMs: Math.round(buffer.duration * 1000),
      name: file.name,
    };
  } catch (err) {
    if (err instanceof Error && err.message === DECODE_ERROR_MESSAGE) {
      throw err;
    }
    throw new Error(DECODE_ERROR_MESSAGE, { cause: err });
  }
}
