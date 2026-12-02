import { routineBeats, type Routine, type SongSection } from '../routine/types';

/**
 * Renders a routine's song to an AudioBuffer with an OfflineAudioContext.
 * Everything is synthesized from oscillators and noise, so the music is
 * entirely our own: no samples, no licensing.
 */
const SAMPLE_RATE = 44100;
/** Extra render time after each bar so decays (crash, pad release) aren't cut off. */
const TAIL = 2;

type BarJob = (s: Synth) => void;

/**
 * Every node in an OfflineAudioContext is processed for the whole render,
 * so rendering one long song graph is very slow. Instead each distinct bar
 * is rendered in its own short context and the results are mixed together.
 */
export async function renderSong(routine: Routine): Promise<AudioBuffer> {
  const spb = 60 / routine.bpm;
  const bpb = routine.beatsPerBar;
  const barDur = bpb * spb;
  const { progression } = routine.song;

  // Lay out the bars; identical bars share one render (same key).
  const bars: { key: string; job: BarJob }[] = [];
  let musicBar = 0;
  for (const section of routine.song.sections) {
    for (let b = 0; b < section.bars; b++) {
      if (section.click) {
        bars.push({
          key: 'click',
          job: (s) => {
            for (let beat = 0; beat < bpb; beat++) s.click(beat * spb, beat === 0);
          },
        });
        continue;
      }
      const ci = musicBar % progression.length;
      const chord = progression[ci];
      // Melody: one note per eighth, looping over the song's bars.
      const melody = routine.song.melody ?? [];
      const perBar = bpb * 2;
      const melodyBars = Math.max(1, Math.floor(melody.length / perBar));
      const mi = musicBar % melodyBars;
      const barMelody = section.zurna ? melody.slice(mi * perBar, mi * perBar + perBar) : [];
      bars.push({
        key: `${JSON.stringify(section)}|${ci}|${section.zurna ? mi : '-'}`,
        job: (s) => renderBar(s, section, chord.bass, chord.notes, 0, spb, bpb, barMelody),
      });
      musicBar++;
    }
  }
  if (routine.song.endHit) {
    const chord = progression[0];
    bars.push({
      key: 'end',
      job: (s) => {
        s.kick(0);
        s.crash(0);
        s.bass(0, chord.bass, spb * 2);
        s.pad(0, chord.notes, barDur);
        s.stab(0, chord.notes.map((n) => n + 12), 0.6);
      },
    });
  }

  const unique = new Map<string, Promise<AudioBuffer>>();
  for (const { key, job } of bars) {
    if (!unique.has(key)) unique.set(key, renderClip(barDur + TAIL, job));
  }
  const clips = new Map<string, AudioBuffer>();
  await Promise.all([...unique].map(async ([key, p]) => clips.set(key, await p)));

  // Mix all bars into the final song buffer.
  const length = Math.ceil((routineBeats(routine) * spb + TAIL) * SAMPLE_RATE);
  const out = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: SAMPLE_RATE });
  for (let ch = 0; ch < 2; ch++) {
    const dest = out.getChannelData(ch);
    bars.forEach(({ key }, i) => {
      const src = clips.get(key)!.getChannelData(ch);
      const offset = Math.round(i * barDur * SAMPLE_RATE);
      const n = Math.min(src.length, dest.length - offset);
      for (let k = 0; k < n; k++) dest[offset + k] += src[k];
    });
    // Gentle soft clip instead of a compressor (bars are mixed after rendering).
    for (let k = 0; k < dest.length; k++) dest[k] = Math.tanh(dest[k] * 1.2) / 1.2;
  }
  return out;
}

function renderClip(duration: number, job: BarJob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE);
  const master = ctx.createGain();
  master.gain.value = 0.85;
  master.connect(ctx.destination);
  job(new Synth(ctx, master));
  return ctx.startRendering();
}

function renderBar(
  s: Synth,
  sec: SongSection,
  bassRoot: number,
  notes: number[],
  t0: number,
  spb: number,
  bpb: number,
  melody: number[] = [],
): void {
  const eighth = spb / 2;
  const sixteenth = spb / 4;
  melody.forEach((note, i) => {
    if (!note) return;
    // Hold through following rests for a legato, reedy line.
    let len = 1;
    while (i + len < melody.length && melody[i + len] === 0) len++;
    s.zurna(t0 + i * eighth, note, eighth * len * 0.95);
  });
  for (let beat = 0; beat < bpb; beat++) {
    const t = t0 + beat * spb;
    if (sec.davul) {
      // "Düm" on every beat (stronger on 1 and 3), "tek" on the off-beat,
      // plus a quick double "tek" leading into beats 2 and 4.
      s.dum(t, beat % 2 === 0 ? 1 : 0.75);
      s.tek(t + eighth, 0.3);
      if (beat % 2 === 0) s.tek(t + eighth + sixteenth, 0.2);
    }
    if (sec.kick) s.kick(t);
    if (sec.clap && beat % 2 === 1) s.clap(t);
    if (sec.hats) {
      s.hat(t, 0.07, false);
      s.hat(t + eighth, 0.16, true);
    }
    if (sec.bass) {
      s.bass(t, bassRoot, eighth * 0.9);
      s.bass(t + eighth, bassRoot + 12, eighth * 0.9);
    }
    if (sec.stabs) s.stab(t + eighth, notes.map((n) => n + 12), 0.14);
    if (sec.arp) {
      const arp = [notes[0], notes[1], notes[2], notes[0] + 12];
      for (let i = 0; i < 4; i++) s.arp(t + i * sixteenth, arp[(beat * 4 + i) % 4] + 12);
    }
  }
  if (sec.pad) s.pad(t0, notes, bpb * spb);
}

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);

class Synth {
  private readonly ctx: OfflineAudioContext;
  private readonly noise: AudioBuffer;
  private readonly drums: GainNode;
  private readonly bassBus: BiquadFilterNode;
  private readonly synthBus: BiquadFilterNode;
  private readonly padBus: GainNode;

  constructor(ctx: OfflineAudioContext, out: AudioNode) {
    this.ctx = ctx;

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    this.drums = ctx.createGain();
    this.drums.gain.value = 0.9;
    this.drums.connect(out);

    this.bassBus = ctx.createBiquadFilter();
    this.bassBus.type = 'lowpass';
    this.bassBus.frequency.value = 650;
    this.bassBus.Q.value = 4;
    this.bassBus.connect(out);

    this.synthBus = ctx.createBiquadFilter();
    this.synthBus.type = 'lowpass';
    this.synthBus.frequency.value = 3200;
    this.synthBus.connect(out);

    this.padBus = ctx.createGain();
    this.padBus.gain.value = 1;
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1400;
    this.padBus.connect(padFilter).connect(out);
  }

  private env(t: number, peak: number, attack: number, decay: number, dest: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    g.connect(dest);
    return g;
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, dest: AudioNode): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }

  private noiseBurst(t: number, dur: number, filter: BiquadFilterType, freq: number, dest: AudioNode): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = filter;
    f.frequency.value = freq;
    src.connect(f).connect(dest);
    src.start(t, Math.random() * 0.5, dur + 0.05);
  }

  kick(t: number): void {
    const g = this.env(t, 1, 0.002, 0.32, this.drums);
    const o = this.osc('sine', 150, t, 0.4, g);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  }

  clap(t: number): void {
    const g = this.env(t, 0.45, 0.002, 0.2, this.drums);
    this.noiseBurst(t, 0.25, 'bandpass', 1800, g);
  }

  hat(t: number, level: number, open: boolean): void {
    const decay = open ? 0.12 : 0.04;
    const g = this.env(t, level, 0.001, decay, this.drums);
    this.noiseBurst(t, decay + 0.02, 'highpass', 7500, g);
  }

  crash(t: number): void {
    const g = this.env(t, 0.3, 0.002, 1.8, this.drums);
    this.noiseBurst(t, 1.9, 'highpass', 4000, g);
  }

  click(t: number, accent: boolean): void {
    const g = this.env(t, 0.35, 0.001, 0.06, this.drums);
    this.osc('sine', accent ? 1600 : 1000, t, 0.08, g);
  }

  bass(t: number, midi: number, dur: number): void {
    const g = this.env(t, 0.32, 0.005, dur, this.bassBus);
    this.osc('sawtooth', mtof(midi), t, dur, g);
  }

  stab(t: number, notes: number[], dur: number): void {
    for (const n of notes) {
      const g = this.env(t, 0.05, 0.004, dur, this.synthBus);
      this.osc('square', mtof(n), t, dur, g);
    }
  }

  /** Davul bass side: a deep, boomy hit. */
  dum(t: number, level: number): void {
    const g = this.env(t, level, 0.003, 0.5, this.drums);
    const o = this.osc('sine', 95, t, 0.55, g);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.18);
    const thump = this.env(t, level * 0.35, 0.001, 0.08, this.drums);
    this.noiseBurst(t, 0.1, 'lowpass', 400, thump);
  }

  /** Davul stick side: a short, bright "tek". */
  tek(t: number, level: number): void {
    const g = this.env(t, level, 0.001, 0.05, this.drums);
    this.noiseBurst(t, 0.07, 'highpass', 2500, g);
    const tone = this.env(t, level * 0.4, 0.001, 0.04, this.drums);
    this.osc('triangle', 820, t, 0.06, tone);
  }

  /** Zurna-like reed lead: bright buzzy tone with vibrato. */
  zurna(t: number, midi: number, dur: number): void {
    const ctx = this.ctx;
    const freq = mtof(midi);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.06, t + 0.03);
    g.gain.setValueAtTime(0.06, t + Math.max(0.03, dur - 0.05));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1400;
    band.Q.value = 0.9;
    g.connect(band).connect(this.synthBus);

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const depth = ctx.createGain();
    depth.gain.value = freq * 0.012;
    lfo.connect(depth);
    lfo.start(t);
    lfo.stop(t + dur + 0.05);

    for (const type of ['sawtooth', 'square'] as OscillatorType[]) {
      const o = this.osc(type, freq, t, dur, g);
      depth.connect(o.frequency);
    }
  }

  arp(t: number, midi: number): void {
    const g = this.env(t, 0.045, 0.003, 0.1, this.synthBus);
    this.osc('square', mtof(midi), t, 0.12, g);
  }

  pad(t: number, notes: number[], dur: number): void {
    for (const n of notes) {
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.15);
      g.gain.setValueAtTime(0.05, t + dur - 0.2);
      g.gain.linearRampToValueAtTime(0.0001, t + dur);
      g.connect(this.padBus);
      this.osc('triangle', mtof(n), t, dur, g);
      this.osc('sawtooth', mtof(n) * 1.004, t, dur, g).detune.value = 6;
    }
  }
}
