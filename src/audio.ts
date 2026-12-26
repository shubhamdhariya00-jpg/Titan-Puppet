import type { Cue } from './mission';

const NOTES: Record<Cue, number[]> = {
  grab: [135, 83], correct: [440, 554, 659], incoming: [345, 490],
  wrong: [222, 166], miss: [140, 95, 68],
};
export class Sound {
  muted = false;
  private context?: AudioContext;

  unlock() {
    this.context ??= new AudioContext();
    void this.context.resume().catch(() => {});
  }

  play(cue: Cue) {
    const context = this.context;
    if (this.muted || !context || context.state !== 'running') return;
    NOTES[cue].forEach((frequency, i) => {
      const start = context.currentTime + i * 0.085;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = cue === 'grab' || cue === 'miss' ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(cue === 'incoming' ? 0.065 : 0.16, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.15);
    });
  }
}
