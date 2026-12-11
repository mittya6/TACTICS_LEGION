// ============================================================================
// Retro SRPG Sound Synthesizer (Web Audio API)
// ============================================================================
/* exported SoundManager, AUDIO_SETTINGS */

// 音量設定（マスター / BGM / SE、いずれも 0〜1）。localStorage に 0〜100 の整数（%）で保存する。
// BGM は registerBgm で登録しておくと、音量変更が再生中の曲にも即時反映される
const AUDIO_SETTINGS_KEY = 'emblem-of-phaser-audio-settings';
const AUDIO_SETTINGS = {
  master: 1,
  bgm: 1,
  se: 1,
  bgmSounds: new Set(),

  bgmVolume() {
    return this.master * this.bgm;
  },

  seVolume() {
    return this.master * this.se;
  },

  set(key, value) {
    this[key] = Math.min(1, Math.max(0, value));
    this.save();
    this.applyBgmVolumes();
  },

  registerBgm(sound) {
    this.bgmSounds.add(sound);
    sound.setVolume(this.bgmVolume());
  },

  unregisterBgm(sound) {
    this.bgmSounds.delete(sound);
  },

  applyBgmVolumes() {
    this.bgmSounds.forEach(sound => sound.setVolume(this.bgmVolume()));
  },

  save() {
    try {
      const data = {};
      ['master', 'bgm', 'se'].forEach(k => {
        data[k] = Math.round(this[k] * 100);
      });
      localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(data));
    } catch {
      // localStorage が使えない環境では保存せずに動く
    }
  },

  load() {
    try {
      const data = JSON.parse(localStorage.getItem(AUDIO_SETTINGS_KEY));
      ['master', 'bgm', 'se'].forEach(k => {
        if (data && Number.isFinite(data[k])) this[k] = Math.min(1, Math.max(0, data[k] / 100));
      });
    } catch {
      // 読み込めないときはデフォルト値のまま
    }
  }
};
AUDIO_SETTINGS.load();

class SoundManager {
  constructor() {
    this.ctx = null;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  playTone(freq, type, duration, delay = 0, baseVol = 0.12, slideTo = null) {
    const vol = baseVol * AUDIO_SETTINGS.seVolume();
    if (vol <= 0) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }

    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playNoise(duration, delay = 0, baseVol = 0.15) {
    const vol = baseVol * AUDIO_SETTINGS.seVolume();
    if (vol <= 0) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);

    noise.start(now);
    noise.stop(now + duration);
  }

  cursor() {
    this.playTone(880, 'triangle', 0.04, 0, 0.06);
  }

  select() {
    this.playTone(587.33, 'square', 0.06, 0, 0.09);
    this.playTone(880, 'square', 0.09, 0.05, 0.09);
  }

  cancel() {
    this.playTone(440, 'square', 0.06, 0, 0.08);
    this.playTone(293.66, 'square', 0.09, 0.05, 0.08);
  }

  step() {
    this.playTone(240, 'triangle', 0.045, 0, 0.07, 140);
  }

  hit() {
    this.playNoise(0.14, 0, 0.22);
    this.playTone(180, 'sawtooth', 0.14, 0, 0.16, 55);
  }

  crit() {
    this.playTone(1046.5, 'square', 0.07, 0, 0.15, 523.25);
    this.playNoise(0.25, 0.04, 0.3);
    this.playTone(260, 'sawtooth', 0.22, 0.04, 0.22, 45);
  }

  miss() {
    this.playTone(520, 'sine', 0.12, 0, 0.09, 980);
  }

  magic() {
    this.playTone(440, 'sine', 0.1, 0, 0.1, 880);
    this.playTone(660, 'triangle', 0.15, 0.06, 0.12, 1320);
  }

  heal() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playTone(f, 'sine', 0.14, idx * 0.07, 0.11);
    });
  }

  phaseChange(isPlayer) {
    if (isPlayer) {
      const notes = [440, 554.37, 659.25, 880];
      notes.forEach((f, idx) => {
        this.playTone(f, 'triangle', 0.18, idx * 0.07, 0.12);
      });
    } else {
      const notes = [392, 349.23, 311.13, 261.63];
      notes.forEach((f, idx) => {
        this.playTone(f, 'sawtooth', 0.18, idx * 0.08, 0.09);
      });
    }
  }

  levelUp() {
    // Classic Fire Emblem-inspired celebratory brass arpeggio
    const melody = [
      { f: 523.25, d: 0.1, t: 0.0 },
      { f: 523.25, d: 0.1, t: 0.11 },
      { f: 523.25, d: 0.1, t: 0.22 },
      { f: 523.25, d: 0.25, t: 0.33 },
      { f: 415.30, d: 0.22, t: 0.58 },
      { f: 466.16, d: 0.22, t: 0.80 },
      { f: 523.25, d: 0.15, t: 1.02 },
      { f: 466.16, d: 0.10, t: 1.20 },
      { f: 523.25, d: 0.45, t: 1.32 }
    ];
    melody.forEach(n => {
      this.playTone(n.f, 'square', n.d, n.t, 0.11);
    });
  }

  victory() {
    const melody = [
      { f: 523.25, d: 0.14, t: 0.0 },
      { f: 659.25, d: 0.14, t: 0.15 },
      { f: 783.99, d: 0.14, t: 0.30 },
      { f: 1046.5, d: 0.35, t: 0.45 },
      { f: 783.99, d: 0.15, t: 0.82 },
      { f: 1046.5, d: 0.55, t: 1.00 }
    ];
    melody.forEach(n => {
      this.playTone(n.f, 'square', n.d, n.t, 0.12);
    });
  }

  defeat() {
    const melody = [
      { f: 392.00, d: 0.25, t: 0.0 },
      { f: 369.99, d: 0.25, t: 0.28 },
      { f: 349.23, d: 0.25, t: 0.56 },
      { f: 329.63, d: 0.60, t: 0.84 }
    ];
    melody.forEach(n => {
      this.playTone(n.f, 'sawtooth', n.d, n.t, 0.10);
    });
  }
}

window.sfx = new SoundManager();

