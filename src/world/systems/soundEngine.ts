import type { WeatherKind } from "./atmosphere";

const STORAGE_KEY_MUTED = "reallife_world_sound_muted";

/**
 * Lightweight zero-dependency Web Audio synthesizer for cozy village SFX & weather ambience.
 * Automatically unlocks AudioContext on the first user gesture (pointerdown / keydown)
 * and awaits resume() before scheduling tones so short SFX never get swallowed.
 */
class CozySoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private currentWeather: WeatherKind = "clear";
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private unlockBound = false;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(STORAGE_KEY_MUTED) === "1";
      } catch {
        this.muted = false;
      }
      this.bindAutoUnlock();
    }
  }

  private bindAutoUnlock(): void {
    if (this.unlockBound || typeof window === "undefined") return;
    this.unlockBound = true;

    const unlock = () => {
      if (this.muted) return;
      const ctx = this.getOrCreateContext();
      if (!ctx) return;
      if (ctx.state === "suspended") {
        void ctx.resume().then(() => {
          if (this.currentWeather !== "clear" && !this.ambienceSource) {
            this.startAmbience(ctx, this.currentWeather);
          }
        });
      }
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };

    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock, { passive: true });
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): void {
    this.muted = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY_MUTED, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
    }
    if (next) {
      this.stopAmbience();
    } else {
      const ctx = this.getOrCreateContext();
      if (ctx) {
        void ctx.resume().then(() => {
          if (this.currentWeather !== "clear") {
            this.startAmbience(ctx, this.currentWeather);
          }
        });
      }
    }
  }

  private getOrCreateContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  private withReadyContext(cb: (ctx: AudioContext) => void): void {
    const ctx = this.getOrCreateContext();
    if (!ctx) return;
    if (ctx.state === "running") {
      cb(ctx);
    } else if (ctx.state === "suspended") {
      void ctx
        .resume()
        .then(() => {
          if (!this.muted && ctx.state === "running") {
            cb(ctx);
          }
        })
        .catch(() => undefined);
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = "sine",
    volume = 0.2,
    delaySec = 0
  ): void {
    this.withReadyContext((ctx) => {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(
          Math.max(20, freqEnd),
          now + durationSec
        );
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(
        volume,
        now + Math.min(0.015, durationSec * 0.25)
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    });
  }

  playJump(): void {
    this.playTone(280, 560, 0.14, "sine", 0.22);
  }

  playLand(): void {
    this.playTone(165, 90, 0.08, "triangle", 0.16);
  }

  playClick(): void {
    this.playTone(540, 420, 0.055, "triangle", 0.14);
  }

  playDoor(): void {
    this.playTone(330, 392, 0.1, "triangle", 0.18, 0);
    this.playTone(392, 494, 0.12, "triangle", 0.18, 0.08);
  }

  playPerfect(): void {
    this.playTone(523.25, 523.25, 0.14, "sine", 0.2, 0);
    this.playTone(659.25, 659.25, 0.14, "sine", 0.2, 0.07);
    this.playTone(783.99, 783.99, 0.16, "sine", 0.2, 0.14);
    this.playTone(1046.5, 1046.5, 0.24, "sine", 0.22, 0.21);
  }

  playCelebration(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.2, "triangle", 0.18, idx * 0.075);
    });
  }

  setWeatherAmbience(weather: WeatherKind): void {
    this.currentWeather = weather;
    this.stopAmbience();
    if (this.muted || weather === "clear") return;

    this.withReadyContext((ctx) => {
      if (this.currentWeather !== weather || this.muted) return;
      this.startAmbience(ctx, weather);
    });
  }

  private startAmbience(ctx: AudioContext, weather: WeatherKind): void {
    this.stopAmbience();
    try {
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = weather === "rain" ? 1100 : 480;

      const gain = ctx.createGain();
      gain.gain.value = weather === "rain" ? 0.11 : 0.065;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();

      this.ambienceSource = source;
      this.ambienceGain = gain;
    } catch {
      // ignore audio errors in restricted environments
    }
  }

  private stopAmbience(): void {
    if (this.ambienceSource) {
      try {
        this.ambienceSource.stop();
        this.ambienceSource.disconnect();
      } catch {
        // ignore
      }
      this.ambienceSource = null;
    }
    if (this.ambienceGain) {
      try {
        this.ambienceGain.disconnect();
      } catch {
        // ignore
      }
      this.ambienceGain = null;
    }
  }
}

export const soundEngine = new CozySoundEngine();
