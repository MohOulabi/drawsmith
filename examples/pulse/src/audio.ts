import type { DiagramDoc } from '@drawsmith/core';
import { notesAt, STEPS } from './sequencer';

function voice(ctx: AudioContext, time: number, lane: number, step: number) {
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  const duration = [0.32, 0.17, 0.065, 0.21, 0.39][lane];
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.exponentialRampToValueAtTime(
    [0.54, 0.24, 0.12, 0.25, 0.16][lane],
    time + 0.004
  );
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

  if (lane === 1 || lane === 2) {
    const buffer = ctx.createBuffer(
      1,
      Math.ceil(ctx.sampleRate * duration),
      ctx.sampleRate
    );
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = lane === 1 ? 900 : 6200;
    noise.connect(filter).connect(gain);
    noise.start(time);
    if (lane === 2) return;
  }
  const oscillator = ctx.createOscillator();
  const pitch = [
    220,
    185,
    0,
    step === 6 ? 110 : 55,
    [330, 440, 494, 523, 659][step % 5],
  ][lane];
  oscillator.type = lane === 3 ? 'triangle' : 'sine';
  oscillator.frequency.setValueAtTime(pitch, time);
  if (lane === 0)
    oscillator.frequency.exponentialRampToValueAtTime(45, time + 0.083);
  oscillator.connect(gain);
  oscillator.start(time);
  oscillator.stop(time + duration);
}

export function play(
  readDoc: () => DiagramDoc,
  tempo: () => number,
  highlight: (step: number) => void
) {
  const context = new AudioContext();
  void context.resume();
  let next = context.currentTime + 0.045;
  let step = 0;
  let animation = 0;
  const pending: { step: number; time: number }[] = [];

  // Queue sound on the audio clock and move the light when it reaches that step.
  function tick() {
    const now = context.currentTime;
    if (next < now) next = now;
    while (next < now + 0.1) {
      for (const lane of notesAt(readDoc(), step))
        voice(context, next, lane, step);
      pending.push({ step, time: next });
      step = (step + 1) % STEPS;
      next += 60 / tempo() / 4;
    }
    while (pending.length && pending[0].time <= now) {
      highlight(pending[0].step);
      pending.shift();
    }
    animation = requestAnimationFrame(tick);
  }
  tick();
  return () => {
    cancelAnimationFrame(animation);
    void context.close();
    highlight(-1);
  };
}
