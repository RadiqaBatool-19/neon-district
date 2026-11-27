// WAV: a stereo 16-bit PCM RIFF file, for the guide-track download and the export's audio.

import type { Stereo } from './mix';

export function encodeWav(st: Stereo, SR: number): ArrayBuffer {
  const n = st.L.length;
  const buf = new ArrayBuffer(44 + n * 4);
  const dv = new DataView(buf);
  const tag = (o: number, s: string) => {
    for (let i = 0; i < 4; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  tag(0, 'RIFF');
  dv.setUint32(4, 36 + n * 4, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  dv.setUint32(16, 16, true); // fmt chunk size
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 2, true); // channels
  dv.setUint32(24, SR, true);
  dv.setUint32(28, SR * 4, true); // byte rate
  dv.setUint16(32, 4, true); // block align
  dv.setUint16(34, 16, true); // bits per sample
  tag(36, 'data');
  dv.setUint32(40, n * 4, true);
  const q = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 32767);
  for (let i = 0, o = 44; i < n; i++, o += 4) {
    dv.setInt16(o, q(st.L[i]), true);
    dv.setInt16(o + 2, q(st.R[i]), true);
  }
  return buf;
}
