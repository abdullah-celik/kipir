/**
 * Plays a pre-rendered song and exposes the song clock. The audio clock is
 * the master clock for the whole game: scoring and the coach follow it.
 */
export class SongPlayer {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private startAt = 0;

  /** Must be called from a user gesture (browser autoplay rules). */
  async play(buffer: AudioBuffer, leadIn = 0.15): Promise<void> {
    this.stop();
    this.ctx ??= new AudioContext({ latencyHint: 'interactive' });
    if (this.ctx.state !== 'running') await this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.ctx.destination);
    this.startAt = this.ctx.currentTime + leadIn;
    src.start(this.startAt);
    this.source = src;
  }

  /** Song position in seconds, corrected for output latency (negative before start). */
  time(): number {
    if (!this.ctx || !this.source) return -1;
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    return this.ctx.currentTime - this.startAt - latency;
  }

  stop(): void {
    try {
      this.source?.stop();
    } catch {
      /* already stopped */
    }
    this.source?.disconnect();
    this.source = null;
  }
}
