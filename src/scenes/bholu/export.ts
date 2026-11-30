// EXPORT (spec §10): Bholu's film through the shared exporter (src/utils/videoExport.ts) — exactly FRAMES frames
// at FPS, H.264 1920×1080 plus AAC 48 kHz stereo — and the separate real-time WebM option. This module only binds
// the film's timing; the API is what the player page and the tests use.
import * as V from '../../utils/videoExport';
import { DUR, FPS, FRAMES } from './score';

export {
  AUDIO_CHUNK,
  AUDIO_SR,
  AVC_CANDIDATES,
  HEIGHT,
  KEYFRAME_EVERY,
  MAX_QUEUE,
  WIDTH,
  browserCodecs,
  canRecordWebm,
  canStreamToDisk,
  resampleRange,
  type EncoderInit,
  type EncoderLike,
  type ExportDeps,
  type ExportTarget,
  type RunOpts,
  type Support,
} from '../../utils/videoExport';

export const FILM: V.Film = Object.freeze({ fps: FPS, frames: FRAMES });
export const FRAME_DURATION_US = V.frameDurationUs(FPS);

export const frameRange = (range?: { t0: number; t1: number }) => V.frameRange(FILM, range);
export const durationsMatch = (videoS: number, audioS: number, fps = FPS) => V.durationsMatch(videoS, audioS, fps);
export const checkMp4Support = (api?: V.CodecApi) => V.checkMp4Support(FPS, api);
export const defaultTarget = (opts: { memory?: boolean; name?: string } = {}) => V.defaultTarget({ fps: FPS, name: opts.name ?? 'bholu-big-stinky-yawn.mp4', memory: opts.memory });

export class ExportSession extends V.ExportSession {
  constructor(deps: V.ExportDeps) {
    super(deps, FILM);
  }
}

export const exportWebmRealtime = (o: Omit<Parameters<typeof V.exportWebmRealtime>[0], 'duration' | 'fps'>) => V.exportWebmRealtime({ ...o, duration: DUR, fps: FPS });
