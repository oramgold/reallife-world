import type { WeatherKind } from "./atmosphere";

const STORAGE_KEY_MUTED = "reallife_world_sound_muted";

/**
 * Lightweight zero-dependency Web Audio synthesizer for cozy village SFX & weather ambience.
 * Respects browser autoplay policies and persists mute preference in localStorage.
 */
class CozySoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private currentWeather: WeatherKind = "clear";
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(STORAGE_KEY_MUTED) === "1";
      } catch {
        this.muted = false;
      }
    }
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
      this.setWeatherAmbience(this.currentWeather);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => undefined);
    }
    return this.ctx;
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType = "sine",
    volume = 0.08,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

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
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.02, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  playJump(): void {
    this.playTone(270, 520, 0.13, "sine", 0.075);
  }

  playLand(): void {
    this.playTone(155, 92, 0.07, "triangle", 0.055);
  }

  playClick(): void {
    this.playTone(520, 420, 0.045, "triangle", 0.045);
  }

  playDoor(): void {
    this.playTone(330, 392, 0.09, "triangle", 0.06, 0);
    this.playTone(392, 494, 0.11, "triangle", 0.06, 0.07);
  }

  playPerfect(): void {
    this.playTone(523.25, 523.25, 0.12, "sine", 0.075, 0);
    this.playTone(659.25, 659.25, 0.12, "sine", 0.075, 0.07);
    this.playTone(783.99, 783.99, 0.14, "sine", 0.075, 0.14);
    this.playTone(1046.5, 1046.5, 0.22, "sine", 0.08, 0.21);
  }

  playCelebration(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, n, 0.18, "triangle", 0.07, idx * 0.075);
    });
  }

  setWeatherAmbience(weather: WeatherKind): void {
    this.currentWeather = weather;
    this.stopAmbience();
    if (this.muted || weather === "clear") return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    try {
      const bufferSize = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // Soft brown/pinkish noise for cozy rain or gentle breeze
        data[i] = (lastOut + 0.04 * white) / 1.04;
        lastOut = data[i];
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = weather === "rain" ? 950 : 420;

      const gain = ctx.createGain();
      gain.gain.value = weather === "rain" ? 0.045 : 0.025;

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
