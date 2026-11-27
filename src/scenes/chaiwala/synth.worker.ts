// Renders the whole score off the main thread and hands back the two channels (transferred, not copied).
import { synth } from './synth';

self.onmessage = (e: MessageEvent<{ SR: number }>) => {
  const o = synth(e.data.SR);
  (self as unknown as Worker).postMessage({ L: o.L, R: o.R, SR: o.SR }, [o.L.buffer, o.R.buffer]);
};
