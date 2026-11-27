// Renders both stems off the main thread and hands back the four channels (transferred, not copied).
import { synth } from './synth';

self.onmessage = (e: MessageEvent<{ SR: number }>) => {
  const o = synth(e.data.SR);
  const bufs = [o.music.L.buffer, o.music.R.buffer, o.sfx.L.buffer, o.sfx.R.buffer] as ArrayBuffer[];
  (self as unknown as Worker).postMessage(o, bufs);
};
