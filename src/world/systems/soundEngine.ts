import type { TimeOfDay, WeatherKind } from "./atmosphere";

const STORAGE_KEY_MUTED = "reallife_world_sound_muted";
const STORAGE_KEY_BGM_OFF = "reallife_world_bgm_off";

// Warm cozy pentatonic chord progression (C major 9 -> A minor 7 -> F major 7 -> G6)
const DAY_BGM_MELODY_HZ = [
  523.25, 659.25, 783.99, 987.77, 783.99, 659.25, // Cmaj7
  440.0, 523.25, 659.25, 783.99, 659.25, 523.25, // Am7
  349.23, 440.0, 523.25, 659.25, 523.25, 440.0, // Fmaj7
  392.0, 493.88, 587.33, 783.99, 587.33, 493.88, // G6
];

const NIGHT_BGM_MELODY_HZ = [
  261.63, 329.63, 392.0, 493.88, 392.0, 329.63,
  220.0, 261.63, 329.63, 392.0, 329.63, 261.63,
  174.61, 220.0, 261.63, 329.63, 261.63, 220.0,
  196.0, 246.94, 293.66, 392.0, 293.66, 246.94,
];

/**
 * Lightweight zero-dependency Web Audio synthesizer for cozy village SFX,
 * gentle lo-fi/music-box BGM loop, and weather ambience.
 */
class CozySoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private bgmOff = false;
  private currentWeather: WeatherKind = "clear";
  private currentTimeOfDay: TimeOfDay = "afternoon";
  private ambienceGain: GainNode | null = null;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private unlockBound = false;

  constructor() {
    if (typeof window !== "undefined") {
      try {
        this.muted = window.localStorage.getItem(STORAGE_KEY_MUTED) === "1";
        this.bgmOff = window.localStorage.getItem(STORAGE_KEY_BGM_OFF) === "1";
      } catch {
        this.muted = false;
        this.bgmOff = false;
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
      const onRunning = () => {
        if (this.currentWeather !== "clear" && !this.ambienceSource) {
          this.startAmbience(ctx, this.currentWeather);
        }
        if (!this.bgmOff) {
          this.startBgmLoop();
        }
      };
      if (ctx.state === "suspended") {
        void ctx.resume().then(onRunning);
      } else if (ctx.state === "running") {
        onRunning();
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

  isBgmOff(): boolean {
    return this.bgmOff;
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
      this.stopBgmLoop();
    } else {
      const ctx = this.getOrCreateContext();
      if (ctx) {
        void ctx.resume().then(() => {
          if (this.currentWeather !== "clear") {
            this.startAmbience(ctx, this.currentWeather);
          }
          if (!this.bgmOff) {
            this.startBgmLoop();
          }
        });
      }
    }
  }

  setBgmOff(next: boolean): void {
    this.bgmOff = next;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY_BGM_OFF, next ? "1" : "0");
      } catch {
        // ignore
      }
    }
    if (next) {
      this.stopBgmLoop();
    } else if (!this.muted) {
      this.withReadyContext(() => {
        this.startBgmLoop();
      });
    }
  }

  setTimeOfDay(timeOfDay: TimeOfDay): void {
    this.currentTimeOfDay = timeOfDay;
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

  private startBgmLoop(): void {
    if (typeof window === "undefined" || this.bgmTimer !== null || this.muted || this.bgmOff) {
      return;
    }
    const tick = () => {
      if (this.muted || this.bgmOff) {
        this.stopBgmLoop();
        return;
      }
      const ctx = this.ctx;
      if (ctx && ctx.state === "running") {
        const isNight = this.currentTimeOfDay === "night";
        const notes = isNight ? NIGHT_BGM_MELODY_HZ : DAY_BGM_MELODY_HZ;
        const freq = notes[this.bgmStep % notes.length];
        this.bgmStep++;

        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = isNight ? "sine" : "triangle";
        osc.frequency.setValueAtTime(freq, now);

        const vol = isNight ? 0.032 : 0.036;
        const dur = isNight ? 0.72 : 0.52;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      }
    };

    this.bgmTimer = window.setInterval(tick, 560);
  }

  private stopBgmLoop(): void {
    if (this.bgmTimer !== null && typeof window !== "undefined") {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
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

  playRadioTune(index: number): void {
    if (this.isMuted() || this.isBgmOff()) return;
    const notes = [[392, 494, 587, 494], [440, 392, 330, 392], [523, 440, 392, 330]][index];
    notes?.forEach((note, beat) => this.playTone(note, note, 0.24, "sine", 0.17, beat * 0.27));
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
      gain.gain.value = weather === "rain" ? 0.1 : 0.055;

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
