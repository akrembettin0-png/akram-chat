"use strict";

/*
  Dream — نموذج محلي لغرفة صوتية وألعاب.
  الصوت: لا توجد أي ملفات صوتية خارجية. كل المؤثرات مولّدة برمجياً
  عبر WebAudio واحد، ولا يبدأ إلا بعد تفاعل واضح من المستخدم.
*/

const STORAGE_KEY = "dream-voice-games-v1";
const BET_OPTIONS = [10, 50, 100, 500, 1000];
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
const formatCoins = (value) => Math.round(Number(value) || 0).toLocaleString("en-US");

function randomInt(maxExclusive) {
  if (window.crypto && typeof window.crypto.getRandomValues === "function") {
    const array = new Uint32Array(1);
    window.crypto.getRandomValues(array);
    return array[0] % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

function weightedPick(items) {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let roll = randomInt(total * 1000) / 1000;
  for (const item of items) {
    roll -= item.weight;
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

class DreamAudioEngine {
  constructor(statusElement) {
    this.statusElement = statusElement;
    this.context = null;
    this.masterGain = null;
    this.gameGain = null;
    this.compressor = null;
    this.enabled = true;
    this.volume = 0.72;
    this.activeVoices = new Set();
    this.longVoices = new Set();
    this.resumeOnInteraction = false;
    this.failed = false;
  }

  setStatus(text) {
    if (this.statusElement) this.statusElement.textContent = text;
  }

  async ensure() {
    if (this.failed) return false;
    try {
      if (!this.context) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) throw new Error("WebAudio غير مدعوم في هذا المتصفح");

        this.context = new AudioCtor({ latencyHint: "interactive" });
        this.compressor = this.context.createDynamicsCompressor();
        this.compressor.threshold.value = -18;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 8;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.18;

        this.masterGain = this.context.createGain();
        this.gameGain = this.context.createGain();
        this.gameGain.connect(this.masterGain);
        this.masterGain.connect(this.compressor);
        this.compressor.connect(this.context.destination);
        this.applyGain(true);

        this.context.addEventListener("statechange", () => {
          if (!this.context) return;
          if (this.context.state === "running") this.setStatus("الصوت جاهز");
          else if (document.visibilityState === "hidden") this.setStatus("الصوت متوقف مؤقتاً");
          else this.setStatus("المس الشاشة لتشغيل الصوت");
        });
      }

      if (this.context.state === "suspended" && document.visibilityState === "visible") {
        await this.context.resume();
      }
      this.resumeOnInteraction = false;
      this.setStatus(this.enabled ? "الصوت جاهز" : "صوت الألعاب مكتوم");
      return this.context.state === "running";
    } catch (error) {
      console.warn("تعذر تشغيل محرك الصوت، ستستمر الواجهة بلا مؤثرات.", error);
      this.failed = true;
      this.setStatus("الصوت غير متاح في هذا المتصفح");
      return false;
    }
  }

  applyGain(immediate = false) {
    if (!this.context || !this.masterGain || !this.gameGain) return;
    const now = this.context.currentTime;
    const masterValue = this.enabled ? 0.9 : 0;
    const gameValue = Math.max(0, Math.min(1, this.volume)) * 0.82;
    if (immediate) {
      this.masterGain.gain.setValueAtTime(masterValue, now);
      this.gameGain.gain.setValueAtTime(gameValue, now);
    } else {
      this.masterGain.gain.cancelScheduledValues(now);
      this.gameGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(masterValue, now, 0.025);
      this.gameGain.gain.setTargetAtTime(gameValue, now, 0.025);
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) this.stopLongVoices();
    this.applyGain();
    this.setStatus(this.enabled ? (this.context ? "الصوت جاهز" : "الصوت يبدأ بعد أول لمسة") : "صوت الألعاب مكتوم");
  }

  setVolume(value) {
    this.volume = Math.max(0, Math.min(1, Number(value) || 0));
    this.applyGain();
  }

  stopVoice(voice) {
    if (!voice) return;
    try {
      const now = this.context ? this.context.currentTime : 0;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0.0001, now, 0.015);
      voice.oscillator.stop(now + 0.06);
    } catch (_) {
      // الصوت قد يكون انتهى أصلاً؛ لا نكسر الواجهة.
    }
    this.activeVoices.delete(voice);
    this.longVoices.delete(voice);
  }

  stopLongVoices() {
    [...this.longVoices].forEach((voice) => this.stopVoice(voice));
  }

  async suspendForHiddenPage() {
    this.stopLongVoices();
    if (!this.context || this.context.state !== "running") return;
    try {
      await this.context.suspend();
      this.resumeOnInteraction = true;
      this.setStatus("الصوت متوقف مؤقتاً");
    } catch (error) {
      console.warn("تعذر تعليق الصوت عند إخفاء الصفحة.", error);
    }
  }

  tone({ frequency = 440, endFrequency = null, duration = 0.14, type = "sine", volume = 0.16, delay = 0, long = false } = {}) {
    if (!this.enabled || !this.context || this.context.state !== "running" || !this.gameGain) return;
    if (long) this.stopLongVoices();
    if (this.activeVoices.size >= 14) {
      const oldest = this.activeVoices.values().next().value;
      this.stopVoice(oldest);
    }

    try {
      const start = this.context.currentTime + Math.max(0, delay);
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(Math.max(30, frequency), start);
      if (endFrequency) {
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), start + duration);
      }
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(this.gameGain);

      const voice = { oscillator, gain, long };
      this.activeVoices.add(voice);
      if (long) this.longVoices.add(voice);
      oscillator.addEventListener("ended", () => {
        this.activeVoices.delete(voice);
        this.longVoices.delete(voice);
        try { oscillator.disconnect(); gain.disconnect(); } catch (_) {}
      }, { once: true });
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    } catch (error) {
      console.warn("تعذر توليد مؤثر صوتي.", error);
    }
  }

  async play(kind) {
    if (!this.enabled) return;
    const ready = await this.ensure();
    if (!ready) return;

    const sequences = {
      click: [{ frequency: 620, duration: 0.07, type: "triangle", volume: 0.1 }],
      chip: [
        { frequency: 920, duration: 0.06, type: "square", volume: 0.055 },
        { frequency: 1320, duration: 0.08, type: "triangle", volume: 0.09, delay: 0.045 }
      ],
      spin: [{ frequency: 220, endFrequency: 760, duration: 0.42, type: "sawtooth", volume: 0.055, long: true }],
      tick: [{ frequency: 780, duration: 0.035, type: "square", volume: 0.035 }],
      reelStop: [{ frequency: 180, endFrequency: 90, duration: 0.11, type: "triangle", volume: 0.16 }],
      lose: [
        { frequency: 330, duration: 0.16, type: "triangle", volume: 0.11 },
        { frequency: 247, duration: 0.22, type: "triangle", volume: 0.1, delay: 0.13 }
      ],
      win: [523, 659, 784, 1047].map((frequency, index) => ({
        frequency, duration: 0.2, type: "triangle", volume: 0.14, delay: index * 0.09, long: index === 0
      })),
      bigWin: [392, 523, 659, 784, 1047, 1319, 1568].map((frequency, index) => ({
        frequency, duration: 0.34, type: index % 2 ? "triangle" : "sine", volume: 0.16, delay: index * 0.11, long: index === 0
      })),
      gift: [880, 1109, 1319, 1760, 1319, 1760].map((frequency, index) => ({
        frequency, duration: 0.3, type: "sine", volume: 0.13, delay: index * 0.12, long: index === 0
      })),
      thunder: [
        { frequency: 95, endFrequency: 45, duration: 0.55, type: "sawtooth", volume: 0.16, long: true },
        { frequency: 1240, endFrequency: 320, duration: 0.28, type: "square", volume: 0.045, delay: 0.03 }
      ]
    };
    (sequences[kind] || sequences.click).forEach((note) => this.tone(note));
  }
}

const $ = (selector) => document.querySelector(selector);
const elements = {
  balance: $("#balanceValue"), dailyCoins: $("#dailyCoinsButton"),
  soundToggle: $("#soundToggleButton"), soundIcon: $("#soundToggleIcon"), soundText: $("#soundToggleText"),
  volume: $("#gameVolume"), audioStatus: $("#audioStatus"),
  seats: $("#seatsGrid"), giftButton: $("#giftButton"), giftOverlay: $("#giftOverlay"),
  raiseHand: $("#raiseHandButton"), micStatus: $("#micStatus"), micLevel: $("#micLevelBar"),
  micStart: $("#micStartButton"), micMute: $("#micMuteButton"), micStop: $("#micStopButton"),
  chatMessages: $("#chatMessages"), chatForm: $("#chatForm"), chatInput: $("#chatInput"),
  betOptions: $("#betOptions"), historyList: $("#historyList"), resetWallet: $("#resetWalletButton"),
  toast: $("#toast"),
  olympusGrid: $("#olympusGrid"), olympusSpin: $("#olympusSpinButton"), olympusMessage: $("#olympusMessage"),
  olympusFree: $("#olympusFreeSpins"), olympusMultiplier: $("#olympusMultiplier"),
  fruitGrid: $("#fruitPartyGrid"), fruitStart: $("#fruitPartyStartButton"), fruitTimer: $("#fruitPartyTimer"), fruitMessage: $("#fruitPartyMessage"),
  luckyWheel: $("#luckyWheel"), luckyChoices: $("#luckyChoices"), luckyChoiceLabel: $("#luckyChoiceLabel"),
  luckySpin: $("#luckySpinButton"), luckyMessage: $("#luckyMessage"),
  classicReels: $("#classicReels"), classicSpin: $("#classicSpinButton"), classicMessage: $("#classicMessage"), jackpot: $("#jackpotValue"),
  roomsGrid: $("#roomsGrid"), createRoomToggle: $("#createRoomToggle"), createRoomForm: $("#createRoomForm"),
  createRoomCancel: $("#createRoomCancel"), newRoomName: $("#newRoomName"), newRoomTopic: $("#newRoomTopic"),
  newRoomPrivacy: $("#newRoomPrivacy"), newRoomPasswordWrap: $("#newRoomPasswordWrap"), newRoomPassword: $("#newRoomPassword"),
  joinRoomForm: $("#joinRoomForm"), joinRoomCode: $("#joinRoomCode"),
  roomTitle: $("#roomTitle"), roomTopic: $("#roomTopic"), roomPrivacyBadge: $("#roomPrivacyBadge"),
  roomInviteBadge: $("#roomInviteBadge"), listenersCount: $("#listenersCount"), chatRoomName: $("#chatRoomName"),
  activeRoomGameLabel: $("#activeRoomGameLabel"), roomSettingsToggle: $("#roomSettingsToggle"),
  roomSettingsForm: $("#roomSettingsForm"), roomSettingsHint: $("#roomSettingsHint"),
  settingsRoomName: $("#settingsRoomName"), settingsRoomTopic: $("#settingsRoomTopic"),
  settingsRoomPrivacy: $("#settingsRoomPrivacy"), settingsRoomPassword: $("#settingsRoomPassword"),
  copyInviteButton: $("#copyInviteButton"), regenerateInviteButton: $("#regenerateInviteButton"),
  deleteRoomButton: $("#deleteRoomButton")
};


/* ---------- رموز أصلية غنية مولّدة لـ Dream ---------- */
let svgUid = 0;
function symbolArt(kind, extraClass = "") {
  const src = window.DREAM_SYMBOLS && window.DREAM_SYMBOLS[kind];
  if (!src) return "";
  return `<img class="symbol-art ${extraClass}" src="${src}" alt="" aria-hidden="true" draggable="false" decoding="async">`;
}
function gameSymbol(kind) {
  if (["seven","bell","diamond","coin"].includes(kind)) return classicSvg(kind);
  if (["orange","lemon","grape","apple","strawberry","mango","watermelon","cherry","plum"].includes(kind)) return fruitSvg(kind);
  return olympusSvg(kind);
}
function svgDefs(id, stops) {
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1">${stops.map(([o,c])=>`<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>
  <radialGradient id="${id}g" cx=".34" cy=".24" r=".82"><stop offset="0" stop-color="#fff" stop-opacity=".72"/><stop offset=".42" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs>`;
}
function fruitSvg(kind) {
  const art = symbolArt(kind, "fruit-art");
  if (art) return art;
  const id = `fruit${++svgUid}`;
  const palettes = {
    orange:["#fff0b3","#ff9f2e","#d95f06","#7c2d12"], lemon:["#fffbd1","#ffe45c","#eab308","#854d0e"],
    apple:["#ffd7dc","#f43f5e","#be123c","#4c0519"], strawberry:["#ffd7e6","#fb4d7d","#be123c","#4c0519"],
    mango:["#fff0b3","#ffb02e","#f97316","#9a3412"], watermelon:["#bbf7d0","#22c55e","#15803d","#052e16"],
    cherry:["#ffd7dc","#e11d48","#9f1239","#4c0519"], plum:["#e9d5ff","#8b5cf6","#5b21b6","#2e1065"],
    grape:["#e9d5ff","#8b5cf6","#6d28d9","#2e1065"]
  };
  const c = palettes[kind] || palettes.apple;
  const leaf = `<path d="M52 22c10-13 28-15 38-7-6 12-24 18-38 7Z" fill="url(#${id}leaf)"/><path d="M52 24c2-8 7-14 14-18" fill="none" stroke="#6b4423" stroke-width="5" stroke-linecap="round"/>`;
  const leafDef = `<linearGradient id="${id}leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#bbf7d0"/><stop offset=".55" stop-color="#22c55e"/><stop offset="1" stop-color="#14532d"/></linearGradient>`;
  let body = "";
  if (kind === "grape") {
    const grapes = [[38,42],[58,38],[76,46],[30,62],[50,60],[70,64],[40,82],[60,84],[50,100]];
    body = grapes.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="17" fill="url(#${id})" stroke="rgba(255,255,255,.22)"/><ellipse cx="${x-6}" cy="${y-7}" rx="5" ry="3" fill="#fff" opacity=".5" transform="rotate(-28 ${x-6} ${y-7})"/>`).join("");
  } else if (kind === "cherry") {
    body = `<path d="M58 18c-8 20-18 34-34 48M58 18c8 18 18 30 30 42" fill="none" stroke="#4d7c0f" stroke-width="5" stroke-linecap="round"/>
      <circle cx="34" cy="82" r="27" fill="url(#${id})"/><circle cx="76" cy="76" r="30" fill="url(#${id})"/>
      <ellipse cx="24" cy="70" rx="8" ry="5" fill="#fff" opacity=".62" transform="rotate(-28 24 70)"/><ellipse cx="64" cy="62" rx="9" ry="5" fill="#fff" opacity=".62" transform="rotate(-28 64 62)"/>`;
  } else if (kind === "watermelon") {
    body = `<path d="M14 42a46 46 0 0 0 92 0Z" fill="#14532d"/><path d="M21 42a39 39 0 0 0 78 0Z" fill="#dcfce7"/><path d="M28 42a32 32 0 0 0 64 0Z" fill="url(#${id})"/>
      ${[42,58,74].map(x=>`<ellipse cx="${x}" cy="${58+Math.abs(58-x)/5}" rx="3" ry="5" fill="#1f2937"/>`).join("")}
      <ellipse cx="42" cy="52" rx="13" ry="5" fill="#fff" opacity=".35" transform="rotate(-18 42 52)"/>`;
  } else if (kind === "strawberry") {
    body = `<path d="M60 112C34 88 24 66 30 48c5-15 24-20 30-10 6-10 25-5 30 10 6 18-4 40-30 64Z" fill="url(#${id})"/>
      <path d="M34 42c10-12 20-8 26 2 6-10 16-14 26-2-8 8-16 8-26 2-10 6-18 6-26-2Z" fill="url(#${id}leaf)"/>
      ${[[44,62],[60,58],[76,62],[50,80],[70,80],[60,96]].map(([x,y])=>`<ellipse cx="${x}" cy="${y}" rx="2.4" ry="4" fill="#ffe4e6" opacity=".82"/>`).join("")}
      <ellipse cx="44" cy="54" rx="9" ry="5" fill="#fff" opacity=".5" transform="rotate(-28 44 54)"/>`;
  } else if (kind === "lemon") {
    body = `<path d="M18 72c8-30 38-48 66-42 18 4 24 20 16 36-10 22-42 34-66 24C20 84 15 82 18 72Z" fill="url(#${id})" transform="rotate(-18 60 60)"/>
      <ellipse cx="42" cy="48" rx="15" ry="6" fill="#fff" opacity=".55" transform="rotate(-28 42 48)"/>`;
  } else {
    const rx = kind === "mango" ? 38 : 40, ry = kind === "mango" ? 46 : 42;
    body = `<ellipse cx="60" cy="70" rx="${rx}" ry="${ry}" fill="url(#${id})"/>
      <path d="M28 88c18 18 46 20 64 2-14 24-50 26-64-2Z" fill="#000" opacity=".14"/>
      <ellipse cx="42" cy="48" rx="14" ry="7" fill="#fff" opacity=".52" transform="rotate(-28 42 48)"/>`;
  }
  return `<svg class="symbol-svg" viewBox="0 0 120 120" aria-hidden="true">${svgDefs(id,[[0,c[0]],[.38,c[1]],[.72,c[2]],[1,c[3]]])}<defs>${leafDef}</defs>${kind==="watermelon"?"":leaf}${body}<ellipse cx="60" cy="108" rx="34" ry="6" fill="#000" opacity=".18"/></svg>`;
}
function olympusSvg(kind) {
  const art = symbolArt(kind, "olympus-art");
  if (art) return art;
  const id = `oly${++svgUid}`;
  const gold = [[0,"#fff7c2"],[.3,"#f6c453"],[.58,"#b97a16"],[.8,"#ffe28a"],[1,"#8a5410"]];
  const violet = [[0,"#e9e2ff"],[.38,"#9d7bff"],[.72,"#5b21b6"],[1,"#1e1245"]];
  const cyan = [[0,"#e0fbff"],[.38,"#67e8f9"],[.72,"#1593b5"],[1,"#083344"]];
  let defs = svgDefs(id, kind === "gem" || kind === "scatter" ? cyan : kind === "moon" || kind === "vase" ? violet : gold);
  let body = "";
  if (kind === "crown") body = `<path d="M18 88 12 38l28 24L60 18l20 44 28-24-6 50Z" fill="url(#${id})" stroke="#7c4a08" stroke-width="3" stroke-linejoin="round"/>
    <rect x="17" y="86" width="86" height="15" rx="6" fill="url(#${id})" stroke="#7c4a08" stroke-width="3"/>
    <circle cx="60" cy="72" r="10" fill="#e11d48" stroke="#fff" stroke-width="2"/><circle cx="34" cy="80" r="7" fill="#37c8e8"/><circle cx="86" cy="80" r="7" fill="#8b5cf6"/>
    <path d="M24 46l18 18M60 30v34M96 46 78 64" stroke="#fff7c2" stroke-width="4" stroke-linecap="round" opacity=".72"/>`;
  else if (kind === "bolt") body = `<path d="M70 6 28 68h27L42 114 94 42H64Z" fill="url(#${id})" stroke="#8a5410" stroke-width="3" stroke-linejoin="round"/>
    <path d="M66 18 42 58h18L50 92 78 50H58Z" fill="#fff7c2" opacity=".72"/>`;
  else if (kind === "gem") body = `<path d="M34 18h52l22 30-48 58L12 48Z" fill="url(#${id})" stroke="#cffafe" stroke-width="3" stroke-linejoin="round"/>
    <path d="M12 48h96M34 18l26 88 26-88M34 18l-8 30M86 18l8 30" fill="none" stroke="#ecfeff" stroke-width="3" opacity=".72"/>
    <path d="M34 18h52l-26 30Z" fill="#fff" opacity=".34"/><ellipse cx="42" cy="38" rx="13" ry="5" fill="#fff" opacity=".62" transform="rotate(-24 42 38)"/>`;
  else if (kind === "vase") body = `<path d="M42 14h36l-5 18c18 10 24 28 18 48-6 22-20 32-31 32S35 102 29 80c-6-20 0-38 18-48Z" fill="url(#${id})" stroke="#d8ccff" stroke-width="3"/>
    <path d="M38 52c14 10 30 10 44 0M34 78c16 12 36 12 52 0" fill="none" stroke="#f6c453" stroke-width="5" stroke-linecap="round"/>
    <path d="M60 58l8 14-8 14-8-14Z" fill="#f6c453"/><ellipse cx="45" cy="48" rx="8" ry="18" fill="#fff" opacity=".28" transform="rotate(14 45 48)"/>`;
  else if (kind === "trident") body = `<path d="M60 18v88M28 18v34c0 18 14 28 32 28s32-10 32-28V18M28 18l-8-12M28 18l10-10M60 18l-9-13M60 18l9-13M92 18l-10-10M92 18l8-12" fill="none" stroke="url(#${id})" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M60 24v76" stroke="#fff7c2" stroke-width="3" stroke-linecap="round" opacity=".72"/><circle cx="60" cy="84" r="10" fill="url(#${id})" stroke="#7c4a08" stroke-width="3"/>`;
  else if (kind === "moon") body = `<path d="M82 12a48 48 0 1 0 26 76A38 38 0 0 1 82 12Z" fill="url(#${id})" stroke="#e9e2ff" stroke-width="3"/>
    <path d="M88 28l4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" fill="#f6c453"/><circle cx="42" cy="48" r="7" fill="#fff" opacity=".2"/><circle cx="54" cy="78" r="10" fill="#000" opacity=".12"/>`;
  else if (kind === "scatter") body = `<circle cx="60" cy="60" r="42" fill="url(#${id})" opacity=".34"/><path d="M60 10l11 34 36 1-29 22 10 35-28-21-28 21 10-35-29-22 36-1Z" fill="url(#${id})" stroke="#ecfeff" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="60" cy="60" r="15" fill="#fff" opacity=".88"/><path d="M22 96c22-8 54-8 76 0" stroke="#f6c453" stroke-width="5" stroke-linecap="round"/>`;
  else body = `<path d="M60 8l13 38 40 2-32 25 11 39-32-23-32 23 11-39-32-25 40-2Z" fill="url(#${id})" stroke="#8a5410" stroke-width="3" stroke-linejoin="round"/>
    <path d="M60 22l8 27 28 2-22 17 8 27-22-16-22 16 8-27-22-17 28-2Z" fill="#fff7c2" opacity=".42"/>`;
  return `<svg class="symbol-svg" viewBox="0 0 120 120" aria-hidden="true">${defs}${body}</svg>`;
}
function classicSvg(kind) {
  const art = symbolArt(kind, "classic-art");
  if (art) return art;
  if (kind === "seven") return `<span class="seven-symbol" aria-hidden="true">7</span>`;
  if (["cherry","lemon","grape","orange"].includes(kind)) return fruitSvg(kind);
  const id = `classic${++svgUid}`;
  if (kind === "diamond") return olympusSvg("gem");
  return `<svg class="symbol-svg" viewBox="0 0 120 120" aria-hidden="true">${svgDefs(id,[[0,"#fff7c2"],[.32,"#f6c453"],[.62,"#b97a16"],[1,"#7c4a08"]])}
    <path d="M60 14a10 10 0 0 1 10 10c18 6 28 22 28 44l8 18H14l8-18c0-22 10-38 28-44a10 10 0 0 1 10-10Z" fill="url(#${id})" stroke="#7c4a08" stroke-width="3"/>
    <path d="M28 70c20 10 44 10 64 0" fill="none" stroke="#fff7c2" stroke-width="5" stroke-linecap="round" opacity=".72"/>
    <circle cx="60" cy="98" r="11" fill="url(#${id})" stroke="#7c4a08" stroke-width="3"/><ellipse cx="42" cy="42" rx="10" ry="20" fill="#fff" opacity=".34" transform="rotate(18 42 42)"/></svg>`;
}
function avatarSvg(seed = 0, empty = false) {
  const id = `avatar${++svgUid}`;
  const hues = [["#f6c453","#7c5cff"],["#67e8f9","#2563eb"],["#f0abfc","#7c2bb3"],["#6ee7c8","#0f766e"],["#ffb3bf","#9f1239"],["#c4b5fd","#312e81"]];
  const c = hues[Math.abs(seed) % hues.length];
  if (empty) return `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="46" r="22" fill="none" stroke="#8b93a8" stroke-width="5"/><path d="M24 104c6-24 20-36 36-36s30 12 36 36" fill="none" stroke="#8b93a8" stroke-width="5" stroke-linecap="round"/><path d="M60 38v24M48 50h24" stroke="#f6c453" stroke-width="6" stroke-linecap="round"/></svg>`;
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c[0]}"/><stop offset="1" stop-color="${c[1]}"/></linearGradient></defs>
    <circle cx="60" cy="42" r="25" fill="url(#${id})"/><path d="M18 112c5-30 22-45 42-45s37 15 42 45Z" fill="url(#${id})"/>
    <path d="M35 38c8-22 42-24 50 0-14-9-36-9-50 0Z" fill="#0b1020" opacity=".42"/>
    <ellipse cx="48" cy="34" rx="10" ry="6" fill="#fff" opacity=".42" transform="rotate(-24 48 34)"/>
    <path d="M42 86q18 12 36 0" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/></svg>`;
}
function burstParticles(panel) {
  if (!panel) return;
  const wrap = document.createElement("div"); wrap.className = "win-particles";
  const colors = ["#ffe28a","#f6c453","#b79cff","#67e8f9","#ff8ac2","#6ee7c8"];
  for (let i = 0; i < 34; i += 1) {
    const p = document.createElement("i");
    p.style.setProperty("--x", `${(Math.random() - .5) * 560}px`);
    p.style.setProperty("--y", `${-80 - Math.random() * 300}px`);
    p.style.setProperty("--r", `${(Math.random() - .5) * 720}deg`);
    p.style.setProperty("--p", colors[i % colors.length]);
    p.style.animationDelay = `${Math.random() * .12}s`;
    wrap.append(p);
  }
  panel.append(wrap); window.setTimeout(() => wrap.remove(), 1300);
}

const audio = new DreamAudioEngine(elements.audioStatus);
let toastTimer = null;

function defaultState() {
  return {
    balance: 10000,
    bet: 100,
    jackpot: 25000,
    olympusFreeSpins: 0,
    olympusTotalMultiplier: 1,
    history: []
  };
}

function loadState() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return defaultState();
    const state = { ...defaultState(), ...parsed };
    state.balance = Math.max(0, Math.floor(Number(state.balance) || 0));
    state.bet = BET_OPTIONS.includes(Number(state.bet)) ? Number(state.bet) : 100;
    state.jackpot = Math.max(25000, Math.floor(Number(state.jackpot) || 25000));
    state.olympusFreeSpins = Math.max(0, Math.floor(Number(state.olympusFreeSpins) || 0));
    state.olympusTotalMultiplier = Math.max(1, Math.floor(Number(state.olympusTotalMultiplier) || 1));
    state.history = Array.isArray(state.history) ? state.history.slice(0, 30) : [];
    return state;
  } catch (_) {
    return defaultState();
  }
}

let state = loadState();
const busy = { olympus: false, fruitParty: false, luckyFruit: false, classic777: false, gift: false };

function saveState() {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { elements.toast.hidden = true; }, 2800);
}

function addHistory(text, amount = 0) {
  state.history.unshift({ text, amount: Math.round(amount), at: new Date().toISOString() });
  state.history = state.history.slice(0, 30);
  saveState();
  renderHistory();
}

function renderHistory() {
  elements.historyList.replaceChildren();
  if (!state.history.length) {
    const item = document.createElement("li");
    item.textContent = "لا توجد نتائج بعد. اختر لعبة وابدأ التجربة.";
    elements.historyList.append(item);
    return;
  }
  state.history.forEach((entry) => {
    const item = document.createElement("li");
    const main = document.createElement("span");
    main.textContent = entry.text;
    if (entry.amount) {
      const amount = document.createElement("span");
      amount.className = entry.amount > 0 ? "positive" : "negative";
      amount.textContent = `${entry.amount > 0 ? "+" : ""}${formatCoins(entry.amount)}`;
      main.append(document.createTextNode(" "), amount);
    }
    const time = document.createElement("time");
    time.dateTime = entry.at;
    time.textContent = new Intl.DateTimeFormat("ar-DZ", { hour: "2-digit", minute: "2-digit" }).format(new Date(entry.at));
    item.append(main, time);
    elements.historyList.append(item);
  });
}

function renderWallet() {
  elements.balance.textContent = formatCoins(state.balance);
  elements.jackpot.textContent = formatCoins(state.jackpot);
  elements.olympusFree.textContent = String(state.olympusFreeSpins);
  elements.olympusMultiplier.textContent = `×${state.olympusTotalMultiplier}`;
  document.querySelectorAll(".bet-chip").forEach((chip) => {
    chip.classList.toggle("active", Number(chip.dataset.bet) === state.bet);
  });
  saveState();
}

function debit(amount, label) {
  const cost = Math.max(0, Math.round(amount));
  if (state.balance < cost) {
    showToast("الرصيد لا يكفي لهذا الرهان");
    audio.play("lose");
    return false;
  }
  state.balance -= cost;
  renderWallet();
  if (label) addHistory(label, -cost);
  return true;
}

function credit(amount, label) {
  const prize = Math.max(0, Math.round(amount));
  if (prize > 0) state.balance += prize;
  renderWallet();
  if (label) addHistory(label, prize);
  return prize;
}

/* ---------- الغرف العامة والخاصة والدردشة والهدية ---------- */
const ROOMS_KEY = "dream-rooms-v2";
const unlockedRooms = new Set();
let roomFilter = "all";

function makeInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "DRM-";
  for (let i = 0; i < 6; i += 1) code += alphabet[randomInt(alphabet.length)];
  return code;
}
function roomChat(name, text, system = false) { return { name, text, system, at: new Date().toISOString() }; }
function defaultRooms() {
  return [
    { id:"stars", name:"ليلة النجوم العربية", topic:"نقاش هادئ وألعاب جماعية", privacy:"public", password:"", inviteCode:makeInviteCode(), owner:"أكرم", mine:false, listeners:132, seed:0,
      colors:["rgba(76,43,179,.52)","rgba(9,11,24,.92)"], chat:[roomChat("Dream","مرحباً بك في ليلة النجوم العربية",true),roomChat("ليان","الألعاب تحت الغرفة، جرّب حفلة الفواكه معانا"),roomChat("يوسف","الهدية الجديدة قوية بزاف!")] },
    { id:"friends", name:"مجلس الأصدقاء", topic:"غرفة خاصة للأصدقاء المقربين", privacy:"private", password:"dream", inviteCode:"DRM-FRIEND", owner:"ليان", mine:false, listeners:48, seed:1,
      colors:["rgba(15,95,86,.5)","rgba(7,18,24,.94)"], chat:[roomChat("Dream","هذه غرفة خاصة تجريبية. كلمة السر للتجربة: dream",true),roomChat("سارة","مرحباً بمن دخل بالدعوة")] },
    { id:"games", name:"صالة الألعاب الليلية", topic:"أوليمبوس، فواكه، و777 مع الغرفة", privacy:"public", password:"", inviteCode:makeInviteCode(), owner:"يوسف", mine:false, listeners:286, seed:2,
      colors:["rgba(138,84,16,.48)","rgba(18,10,24,.94)"], chat:[roomChat("Dream","جولة جديدة تبدأ قريباً",true),roomChat("أمين","من يجرّب بوابة أوليمبوس؟")] },
    { id:"music", name:"سهرة موسيقية", topic:"غناء وطلبات أغاني وحديث خفيف", privacy:"public", password:"", inviteCode:makeInviteCode(), owner:"نور", mine:false, listeners:94, seed:3,
      colors:["rgba(124,43,179,.5)","rgba(10,10,28,.94)"], chat:[roomChat("نور","اطلب أغنيتك في الدردشة"),roomChat("كريم","سهرة جميلة الليلة")] },
    { id:"vip", name:"مجلس VIP", topic:"غرفة خاصة هادئة بكلمة سر", privacy:"private", password:"vip", inviteCode:"DRM-VIP777", owner:"سارة", mine:false, listeners:27, seed:4,
      colors:["rgba(92,56,5,.52)","rgba(10,8,18,.96)"], chat:[roomChat("Dream","غرفة VIP تجريبية. كلمة السر: vip",true)] },
    { id:"algeria", name:"قهوة الجزائر", topic:"لهجة جزائرية وضحك ونقاش يومي", privacy:"public", password:"", inviteCode:makeInviteCode(), owner:"أمين", mine:false, listeners:173, seed:5,
      colors:["rgba(21,101,52,.46)","rgba(7,18,20,.94)"], chat:[roomChat("أمين","مرحباً بالجميع في قهوة الجزائر"),roomChat("ليان","واش راكم اليوم؟")] }
  ];
}
function loadRooms() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ROOMS_KEY) || "null");
    if (parsed && Array.isArray(parsed.rooms) && parsed.rooms.length) {
      return { rooms: parsed.rooms, activeRoomId: parsed.activeRoomId || parsed.rooms[0].id };
    }
  } catch (_) {}
  const rooms = defaultRooms();
  return { rooms, activeRoomId: rooms[0].id };
}
let roomState = loadRooms();
function saveRooms() {
  try { window.localStorage.setItem(ROOMS_KEY, JSON.stringify(roomState)); } catch (_) {}
}
function activeRoom() {
  return roomState.rooms.find((room) => room.id === roomState.activeRoomId) || roomState.rooms[0];
}
function roomIsAccessible(room) {
  return room.privacy === "public" || room.mine || unlockedRooms.has(room.id);
}
function renderRooms() {
  elements.roomsGrid.replaceChildren();
  const visible = roomState.rooms.filter((room) =>
    roomFilter === "all" || (roomFilter === "mine" ? room.mine : room.privacy === roomFilter));
  if (!visible.length) {
    const empty = document.createElement("div"); empty.className = "rooms-empty";
    empty.textContent = roomFilter === "mine" ? "ما عندك حتى غرفة بعد. أنشئ أول غرفة من الزر أعلاه." : "لا توجد غرف في هذا التصنيف.";
    elements.roomsGrid.append(empty); return;
  }
  visible.forEach((room) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `room-card${room.id === roomState.activeRoomId ? " active" : ""}`;
    card.style.setProperty("--room-a", room.colors?.[0] || "rgba(76,43,179,.5)");
    card.style.setProperty("--room-b", room.colors?.[1] || "rgba(9,11,24,.92)");
    card.setAttribute("aria-label", `دخول غرفة ${room.name}`);
    card.innerHTML = `
      <span class="room-card-top">
        <span class="room-privacy ${room.privacy}"><svg aria-hidden="true"><use href="#icon-${room.privacy === "private" ? "lock" : "globe"}"/></svg>${room.privacy === "private" ? "خاصة" : "عامة"}</span>
        <span class="room-live-count"><i></i>${formatCoins(room.listeners)} مستمع</span>
      </span>
      <h3></h3><p></p>
      <span class="room-card-meta"><span class="room-owner"><i></i><span></span></span><span class="room-enter">${room.id === roomState.activeRoomId ? "أنت هنا" : "دخول"}</span></span>`;
    card.querySelector("h3").textContent = room.name;
    card.querySelector("p").textContent = room.topic || "غرفة صوتية";
    card.querySelector(".room-owner span").textContent = room.mine ? "غرفتك" : `صاحبها ${room.owner}`;
    card.addEventListener("click", () => selectRoom(room.id));
    elements.roomsGrid.append(card);
  });
}
const seatNamePools = [
  ["أكرم","ليان","يوسف","سارة","أمين","نور","كريم"],
  ["ليان","سارة","نور","أمين","كريم","يوسف","ريم"],
  ["يوسف","أمين","كريم","ليان","سارة","ريم","نور"],
  ["نور","ريم","ليان","سارة","يوسف","أمين","كريم"],
  ["سارة","نور","ريم","ليان","كريم","يوسف","أمين"],
  ["أمين","كريم","يوسف","نور","ليان","سارة","ريم"]
];
function renderSeats() {
  const room = activeRoom();
  const names = seatNamePools[Math.abs(room.seed || 0) % seatNamePools.length];
  const roles = [room.mine ? "صاحب الغرفة" : `صاحبها ${room.owner}`,"مشرفة","متحدث","متحدثة","متحدث","متحدثة","متحدث"];
  const colors = [["#7c5cff","#24124f"],["#d94f9e","#4c1230"],["#37c8e8","#123a5c"],["#35d6a4","#0b3d34"],["#f6c453","#6b3d08"],["#9d7bff","#2b1766"],["#67e8f9","#164e63"]];
  elements.seats.replaceChildren();
  names.forEach((name, index) => {
    const speaking = [0,2,5].includes((index + (room.seed || 0)) % 7);
    const seat = document.createElement("div");
    seat.className = `seat${speaking ? " speaking" : ""}`;
    const avatar = document.createElement("div");
    avatar.className = "seat-avatar";
    avatar.style.setProperty("--seat-a", colors[index][0]);
    avatar.style.setProperty("--seat-b", colors[index][1]);
    avatar.innerHTML = avatarSvg(index + (room.seed || 0));
    const monogram = document.createElement("span"); monogram.className = "seat-monogram"; monogram.textContent = name.slice(0,1);
    const mic = document.createElement("span"); mic.className = "seat-mic";
    mic.innerHTML = `<svg aria-hidden="true"><use href="#icon-mic"/></svg>`;
    avatar.append(monogram, mic);
    const label = document.createElement("span"); label.className = "seat-name"; label.textContent = name;
    const roleEl = document.createElement("span"); roleEl.className = "seat-role"; roleEl.textContent = roles[index];
    seat.append(avatar, label, roleEl); elements.seats.append(seat);
  });
  const emptySeat = document.createElement("div"); emptySeat.className = "seat empty";
  emptySeat.innerHTML = `<div class="seat-avatar">${avatarSvg(0,true)}<span class="seat-mic"><svg aria-hidden="true"><use href="#icon-plus"/></svg></span></div><span class="seat-name">مقعد فارغ</span><span class="seat-role">اطلب الميك</span>`;
  elements.seats.append(emptySeat);
}
function renderChat() {
  const room = activeRoom();
  elements.chatMessages.replaceChildren();
  (room.chat || []).slice(-40).forEach((entry) => {
    const line = document.createElement("div");
    line.className = `chat-line${entry.system ? " system" : ""}`;
    const strong = document.createElement("strong"); strong.textContent = `${entry.name}: `;
    line.append(strong, document.createTextNode(entry.text));
    elements.chatMessages.append(line);
  });
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}
function addChat(name, text, system = false) {
  const room = activeRoom();
  room.chat = Array.isArray(room.chat) ? room.chat : [];
  room.chat.push(roomChat(name, text, system));
  room.chat = room.chat.slice(-60);
  saveRooms(); renderChat();
}
function fillRoomSettings() {
  const room = activeRoom();
  elements.settingsRoomName.value = room.name;
  elements.settingsRoomTopic.value = room.topic || "";
  elements.settingsRoomPrivacy.value = room.privacy;
  elements.settingsRoomPassword.value = room.password || "";
  const editable = Boolean(room.mine);
  [elements.settingsRoomName,elements.settingsRoomTopic,elements.settingsRoomPrivacy,elements.settingsRoomPassword,
   elements.regenerateInviteButton,elements.deleteRoomButton].forEach((el)=>{ el.disabled = !editable; });
  elements.roomSettingsForm.querySelector('button[type="submit"]').disabled = !editable;
  elements.roomSettingsHint.textContent = editable ? "أنت صاحب هذه الغرفة" : `صاحب الغرفة: ${room.owner} — الإعدادات للعرض فقط`;
}
function renderActiveRoom() {
  const room = activeRoom();
  elements.roomTitle.textContent = room.name;
  elements.roomTopic.textContent = room.topic || "غرفة صوتية";
  elements.roomPrivacyBadge.className = `privacy-badge${room.privacy === "private" ? " private" : ""}`;
  elements.roomPrivacyBadge.innerHTML = `<svg aria-hidden="true"><use href="#icon-${room.privacy === "private" ? "lock" : "globe"}"/></svg>${room.privacy === "private" ? "غرفة خاصة" : "غرفة عامة"}`;
  elements.roomInviteBadge.textContent = room.privacy === "private" ? room.inviteCode : "دخول مفتوح";
  elements.listenersCount.textContent = `${formatCoins(room.listeners)} مستمعاً`;
  elements.chatRoomName.textContent = room.name;
  elements.activeRoomGameLabel.textContent = room.name;
  renderRooms(); renderSeats(); renderChat(); fillRoomSettings(); saveRooms();
}
async function selectRoom(roomId, viaInvite = false) {
  const room = roomState.rooms.find((item) => item.id === roomId);
  if (!room) return false;
  await audio.ensure();
  if (!roomIsAccessible(room) && !viaInvite) {
    const password = window.prompt(`غرفة «${room.name}» خاصة. أدخل كلمة السر أو استخدم رمز الدعوة:`);
    if (password === null) return false;
    if (password !== room.password && password.trim().toUpperCase() !== room.inviteCode) {
      showToast("كلمة السر أو رمز الدعوة غير صحيح"); audio.play("lose"); return false;
    }
    unlockedRooms.add(room.id);
  }
  if (viaInvite) unlockedRooms.add(room.id);
  roomState.activeRoomId = room.id;
  elements.roomSettingsForm.hidden = true;
  renderActiveRoom();
  audio.play("chip");
  showToast(`دخلت غرفة ${room.name}`);
  document.querySelector("#room").scrollIntoView({ behavior:"smooth", block:"start" });
  return true;
}
document.querySelectorAll("[data-room-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    roomFilter = button.dataset.roomFilter;
    document.querySelectorAll("[data-room-filter]").forEach((item)=>item.classList.toggle("active", item === button));
    renderRooms();
  });
});
elements.createRoomToggle.addEventListener("click", async () => {
  await audio.ensure();
  elements.createRoomForm.hidden = !elements.createRoomForm.hidden;
  if (!elements.createRoomForm.hidden) elements.newRoomName.focus();
});
elements.createRoomCancel.addEventListener("click", () => { elements.createRoomForm.hidden = true; });
elements.newRoomPrivacy.addEventListener("change", () => {
  elements.newRoomPasswordWrap.hidden = elements.newRoomPrivacy.value !== "private";
});
elements.createRoomForm.addEventListener("submit", async (event) => {
  event.preventDefault(); await audio.ensure();
  const name = elements.newRoomName.value.trim();
  if (!name) return;
  const privacy = elements.newRoomPrivacy.value;
  const password = elements.newRoomPassword.value.trim();
  if (privacy === "private" && password.length < 3) { showToast("اختر كلمة سر من 3 أحرف على الأقل"); return; }
  const room = {
    id:`room-${Date.now()}`, name, topic:elements.newRoomTopic.value.trim() || "غرفة صوتية جديدة",
    privacy, password:privacy === "private" ? password : "", inviteCode:makeInviteCode(), owner:"أنت", mine:true,
    listeners:1, seed:roomState.rooms.length,
    colors:privacy === "private" ? ["rgba(92,56,5,.52)","rgba(10,8,18,.96)"] : ["rgba(76,43,179,.52)","rgba(9,11,24,.92)"],
    chat:[roomChat("Dream",`تم إنشاء غرفة ${name}`,true)]
  };
  roomState.rooms.unshift(room); unlockedRooms.add(room.id); roomState.activeRoomId = room.id;
  elements.createRoomForm.reset(); elements.newRoomPasswordWrap.hidden = true; elements.createRoomForm.hidden = true;
  renderActiveRoom(); audio.play("win");
  showToast(privacy === "private" ? `تم إنشاء الغرفة الخاصة. رمز الدعوة ${room.inviteCode}` : "تم إنشاء الغرفة العامة");
  document.querySelector("#room").scrollIntoView({ behavior:"smooth", block:"start" });
});
elements.joinRoomForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = elements.joinRoomCode.value.trim().toUpperCase();
  const room = roomState.rooms.find((item)=>item.inviteCode === code);
  if (!room) { showToast("رمز الدعوة غير موجود"); audio.play("lose"); return; }
  elements.joinRoomCode.value = "";
  await selectRoom(room.id, true);
});
elements.roomSettingsToggle.addEventListener("click", async () => {
  await audio.ensure(); fillRoomSettings();
  elements.roomSettingsForm.hidden = !elements.roomSettingsForm.hidden;
});
elements.roomSettingsForm.addEventListener("submit", async (event) => {
  event.preventDefault(); await audio.ensure();
  const room = activeRoom(); if (!room.mine) return;
  const privacy = elements.settingsRoomPrivacy.value;
  const password = elements.settingsRoomPassword.value.trim();
  if (privacy === "private" && password.length < 3) { showToast("كلمة السر قصيرة"); return; }
  room.name = elements.settingsRoomName.value.trim() || room.name;
  room.topic = elements.settingsRoomTopic.value.trim();
  room.privacy = privacy; room.password = privacy === "private" ? password : "";
  if (!room.inviteCode) room.inviteCode = makeInviteCode();
  renderActiveRoom(); audio.play("win"); showToast("تم حفظ إعدادات الغرفة");
});
elements.copyInviteButton.addEventListener("click", async () => {
  const code = activeRoom().inviteCode;
  try { await navigator.clipboard.writeText(code); showToast(`تم نسخ رمز الدعوة ${code}`); }
  catch (_) { window.prompt("رمز الدعوة:", code); }
});
elements.regenerateInviteButton.addEventListener("click", async () => {
  const room = activeRoom(); if (!room.mine) return;
  room.inviteCode = makeInviteCode(); renderActiveRoom(); showToast(`رمز الدعوة الجديد ${room.inviteCode}`);
});
elements.deleteRoomButton.addEventListener("click", async () => {
  const room = activeRoom(); if (!room.mine) return;
  if (!window.confirm(`حذف غرفة «${room.name}» من هذا الجهاز؟`)) return;
  roomState.rooms = roomState.rooms.filter((item)=>item.id !== room.id);
  if (!roomState.rooms.length) roomState.rooms = defaultRooms();
  roomState.activeRoomId = roomState.rooms[0].id;
  elements.roomSettingsForm.hidden = true; renderActiveRoom(); showToast("تم حذف الغرفة");
});
elements.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = elements.chatInput.value.trim(); if (!text) return;
  await audio.ensure(); addChat("أنت", text); elements.chatInput.value = ""; audio.play("click");
  const roomId = activeRoom().id;
  window.setTimeout(() => { if (activeRoom().id === roomId) addChat("نور", "وصلت رسالتك، مرحباً بيك في الغرفة"); }, 750);
});
elements.raiseHand.addEventListener("click", async () => {
  await audio.ensure(); audio.play("chip");
  addChat("Dream", "رفعت يدك لطلب الميكروفون", true);
  showToast("تم إرسال طلب الميك داخل النموذج");
});
elements.giftButton.addEventListener("click", async () => {
  if (busy.gift) return;
  await audio.ensure();
  if (!debit(100, `هدية أميرة النجوم في ${activeRoom().name}`)) return;
  busy.gift = true; elements.giftButton.disabled = true;
  elements.giftOverlay.hidden = false; elements.giftOverlay.setAttribute("aria-hidden", "false");
  addChat("Dream", "أرسلت هدية أميرة النجوم إلى الغرفة", true);
  audio.play("gift"); await wait(3850);
  elements.giftOverlay.hidden = true; elements.giftOverlay.setAttribute("aria-hidden", "true");
  elements.giftButton.disabled = false; busy.gift = false;
});

/* ---------- الميكروفون: اختياري فقط ---------- */
const microphone = {
  stream: null,
  source: null,
  analyser: null,
  raf: null,
  muted: false
};

function setMicButtons(active) {
  elements.micStart.disabled = active;
  elements.micMute.disabled = !active;
  elements.micStop.disabled = !active;
  elements.micMute.textContent = microphone.muted ? "إلغاء الكتم" : "كتم";
}

function updateMicMeter() {
  if (!microphone.analyser || !microphone.stream) return;
  const data = new Uint8Array(microphone.analyser.fftSize);
  microphone.analyser.getByteTimeDomainData(data);
  let sum = 0;
  for (const value of data) {
    const normalized = (value - 128) / 128;
    sum += normalized * normalized;
  }
  const rms = Math.sqrt(sum / data.length);
  const percent = microphone.muted ? 0 : Math.min(100, Math.round(rms * 320));
  elements.micLevel.style.width = `${percent}%`;
  microphone.raf = window.requestAnimationFrame(updateMicMeter);
}

async function startMicrophone() {
  if (microphone.stream) return;
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
    elements.micStatus.textContent = "المتصفح لا يدعم اختبار الميكروفون هنا. جرّب Chrome عبر HTTPS أو localhost.";
    showToast("الميكروفون غير متاح في هذا المتصفح");
    return;
  }
  try {
    elements.micStatus.textContent = "بانتظار إذن الميكروفون...";
    const ready = await audio.ensure();
    if (!ready || !audio.context) throw new Error("تعذر فتح محرك الصوت");
    microphone.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      },
      video: false
    });
    microphone.source = audio.context.createMediaStreamSource(microphone.stream);
    microphone.analyser = audio.context.createAnalyser();
    microphone.analyser.fftSize = 1024;
    microphone.analyser.smoothingTimeConstant = 0.72;
    microphone.source.connect(microphone.analyser); // لا نصل الميك بالسماعة حتى لا يحدث صدى.
    microphone.muted = false;
    setMicButtons(true);
    elements.micStatus.textContent = "الميك يعمل للاختبار المحلي فقط، وصوتك لا يُرسل لأي شخص.";
    addChat("Dream", "بدأت اختبار الميكروفون محلياً", true);
    updateMicMeter();
  } catch (error) {
    console.warn("تعذر تشغيل الميكروفون.", error);
    stopMicrophone(false);
    elements.micStatus.textContent = "لم يتم تشغيل الميك. تحقق من الإذن، أو افتح النسخة عبر HTTPS/localhost.";
    showToast("تعذر تشغيل الميكروفون");
  }
}

function stopMicrophone(announce = true) {
  if (microphone.raf) window.cancelAnimationFrame(microphone.raf);
  microphone.raf = null;
  if (microphone.source) {
    try { microphone.source.disconnect(); } catch (_) {}
  }
  if (microphone.analyser) {
    try { microphone.analyser.disconnect(); } catch (_) {}
  }
  if (microphone.stream) {
    microphone.stream.getTracks().forEach((track) => track.stop());
  }
  microphone.stream = null;
  microphone.source = null;
  microphone.analyser = null;
  microphone.muted = false;
  elements.micLevel.style.width = "0%";
  setMicButtons(false);
  elements.micStatus.textContent = "الميك مغلق. لن يعمل إلا إذا ضغطت الزر.";
  if (announce) addChat("Dream", "أوقفت اختبار الميكروفون.", true);
}

elements.micStart.addEventListener("click", startMicrophone);
elements.micStop.addEventListener("click", () => stopMicrophone(true));
elements.micMute.addEventListener("click", () => {
  if (!microphone.stream) return;
  microphone.muted = !microphone.muted;
  microphone.stream.getAudioTracks().forEach((track) => { track.enabled = !microphone.muted; });
  setMicButtons(true);
  elements.micStatus.textContent = microphone.muted ? "الميك مكتوم مؤقتاً." : "الميك يعمل للاختبار المحلي فقط.";
  if (!microphone.muted) audio.play("click");
});

/* ---------- التحكم العام ---------- */
function renderBetOptions() {
  elements.betOptions.replaceChildren();
  BET_OPTIONS.forEach((bet) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "bet-chip";
    button.dataset.bet = String(bet);
    button.textContent = formatCoins(bet);
    button.addEventListener("click", async () => {
      await audio.ensure();
      state.bet = bet;
      renderWallet();
      audio.play("chip");
    });
    elements.betOptions.append(button);
  });
}

document.querySelectorAll("[data-game-tab]").forEach((tab) => {
  tab.addEventListener("click", async () => {
    await audio.ensure();
    document.querySelectorAll("[data-game-tab]").forEach((item) => item.classList.toggle("active", item === tab));
    document.querySelectorAll("[data-game-panel]").forEach((panel) => {
      const active = panel.dataset.gamePanel === tab.dataset.gameTab;
      panel.classList.toggle("active", active);
      panel.hidden = !active;
    });
    audio.play("click");
  });
});

elements.soundToggle.addEventListener("click", async () => {
  const next = !audio.enabled;
  audio.setEnabled(next);
  elements.soundToggle.setAttribute("aria-pressed", String(next));
  elements.soundIcon.innerHTML = `<svg aria-hidden="true"><use href="#icon-${next ? "sound" : "mute"}"/></svg>`;
  elements.soundText.textContent = next ? "صوت الألعاب يعمل" : "صوت الألعاب مكتوم";
  if (next) {
    await audio.ensure();
    audio.play("chip");
  }
});

elements.volume.addEventListener("input", async () => {
  audio.setVolume(Number(elements.volume.value) / 100);
  if (audio.enabled && !audio.context) await audio.ensure();
});

elements.dailyCoins.addEventListener("click", async () => {
  await audio.ensure();
  if (state.balance >= 1000) {
    showToast("عندك رصيد كافٍ للتجربة");
    return;
  }
  credit(5000, "عملات تجريبية إضافية");
  audio.play("win");
  showToast("زدنا لك 5,000 عملة تجريبية");
});

elements.resetWallet.addEventListener("click", async () => {
  if (Object.values(busy).some(Boolean)) return;
  if (!window.confirm("هل تريد تصفير المحفظة وسجل النتائج والعودة إلى 10,000 عملة؟")) return;
  await audio.ensure();
  state = defaultState();
  renderWallet();
  renderHistory();
  renderOlympus(randomOlympusGrid());
  elements.olympusMessage.textContent = "اجمع 8 رموز متشابهة أو أكثر في أي مكان.";
  audio.play("chip");
  showToast("تمت إعادة التجربة");
});

/* ---------- أوليمبوس ---------- */
const olympusSymbols = [
  { id: "crown", icon: "crown", weight: 5, pays: [10, 25, 50] },
  { id: "bolt", icon: "bolt", weight: 8, pays: [2.5, 10, 25] },
  { id: "gem", icon: "gem", weight: 11, pays: [2, 5, 15] },
  { id: "vase", icon: "vase", weight: 14, pays: [1.5, 2, 12] },
  { id: "trident", icon: "trident", weight: 16, pays: [1, 1.5, 10] },
  { id: "moon", icon: "moon", weight: 18, pays: [0.8, 1.2, 8] },
  { id: "star", icon: "star", weight: 20, pays: [0.5, 1, 5] },
  { id: "ring", icon: "ring", weight: 7, pays: [3, 12, 30] },
  { id: "hourglass", icon: "hourglass", weight: 9, pays: [2.2, 7, 20] }
];
const olympusById = Object.fromEntries(olympusSymbols.map((symbol) => [symbol.id, symbol]));

function randomOlympusCell() {
  const roll = randomInt(1000);
  if (roll < 18) return { type: "scatter", id: "scatter", icon: "scatter" };
  if (roll < 43) {
    const value = weightedPick([
      { value: 2, weight: 35 }, { value: 3, weight: 25 }, { value: 5, weight: 18 },
      { value: 10, weight: 11 }, { value: 25, weight: 7 }, { value: 50, weight: 3 }, { value: 100, weight: 1 }
    ]).value;
    return { type: "orb", id: "orb", icon: `×${value}`, value };
  }
  const symbol = weightedPick(olympusSymbols);
  return { type: "symbol", id: symbol.id, icon: symbol.icon };
}

function randomOlympusGrid() {
  return Array.from({ length: 30 }, randomOlympusCell);
}

function renderOlympus(grid, winningIndexes = new Set()) {
  elements.olympusGrid.replaceChildren();
  grid.forEach((cell, index) => {
    const div = document.createElement("div");
    div.className = `olympus-cell${cell.type === "scatter" ? " scatter" : ""}${cell.type === "orb" ? " orb" : ""}${winningIndexes.has(index) ? " win" : ""}`;
    div.innerHTML = cell.type === "orb" ? `${symbolArt("orb", "orb-art")}<span class="orb-value">${cell.icon}</span>` : olympusSvg(cell.icon);
    div.setAttribute("aria-label", cell.type === "orb" ? `مضاعف ${cell.value}` : cell.id);
    elements.olympusGrid.append(div);
  });
}

function evaluateOlympus(grid) {
  const counts = new Map();
  grid.forEach((cell, index) => {
    if (cell.type !== "symbol") return;
    if (!counts.has(cell.id)) counts.set(cell.id, []);
    counts.get(cell.id).push(index);
  });
  let payoutMultiplier = 0;
  const winningIndexes = new Set();
  const winningSymbols = [];
  counts.forEach((indexes, id) => {
    if (indexes.length < 8) return;
    const tier = indexes.length >= 12 ? 2 : indexes.length >= 10 ? 1 : 0;
    payoutMultiplier += olympusById[id].pays[tier];
    indexes.forEach((index) => winningIndexes.add(index));
    winningSymbols.push(`${id}×${indexes.length}`);
  });
  return { payoutMultiplier, winningIndexes, winningSymbols };
}

function cascadeOlympus(grid, winningIndexes) {
  const next = [...grid];
  for (let col = 0; col < 6; col += 1) {
    const survivors = [];
    for (let row = 4; row >= 0; row -= 1) {
      const index = row * 6 + col;
      if (!winningIndexes.has(index)) survivors.push(grid[index]);
    }
    while (survivors.length < 5) survivors.push(randomOlympusCell());
    survivors.reverse();
    for (let row = 0; row < 5; row += 1) next[row * 6 + col] = survivors[row];
  }
  return next;
}

async function playOlympus() {
  if (busy.olympus) return;
  await audio.ensure();
  const usingFreeSpin = state.olympusFreeSpins > 0;
  const bet = state.bet;
  if (usingFreeSpin) {
    state.olympusFreeSpins -= 1;
  } else if (!debit(bet, "رهان بوابة أوليمبوس")) {
    return;
  }

  busy.olympus = true;
  elements.olympusSpin.disabled = true;
  renderWallet();
  audio.play("spin");
  elements.olympusMessage.textContent = usingFreeSpin ? "لفة مجانية... البرق يقترب" : "تدور بوابة أوليمبوس...";

  let grid = randomOlympusGrid();
  const scatterCount = grid.filter((cell) => cell.type === "scatter").length;
  renderOlympus(grid);
  await wait(520);

  let baseWin = 0;
  let cascadeCount = 0;
  let orbMultiplier = 0;
  const seenOrbs = new Set();

  for (let step = 0; step < 12; step += 1) {
    grid.forEach((cell, index) => {
      if (cell.type === "orb" && !seenOrbs.has(`${step}-${index}-${cell.value}`)) {
        // تُحسب كرات الشبكة الحالية مرة واحدة عند أول فوز في هذه الخطوة.
      }
    });
    const result = evaluateOlympus(grid);
    if (!result.winningIndexes.size) break;
    cascadeCount += 1;
    const stepWin = bet * result.payoutMultiplier;
    baseWin += stepWin;
    const currentOrbs = grid.filter((cell) => cell.type === "orb").reduce((sum, cell) => sum + cell.value, 0);
    if (currentOrbs) orbMultiplier = Math.max(orbMultiplier, currentOrbs);
    renderOlympus(grid, result.winningIndexes);
    elements.olympusMessage.textContent = `تتابع ${cascadeCount}: ${result.winningSymbols.join(" + ")} = ${formatCoins(stepWin)} عملة`;
    audio.play(cascadeCount > 1 ? "bigWin" : "win");
    await wait(650);
    grid = cascadeOlympus(grid, result.winningIndexes);
    renderOlympus(grid);
    await wait(380);
  }

  let finalWin = baseWin;
  if (baseWin > 0 && orbMultiplier > 0) {
    if (usingFreeSpin) {
      state.olympusTotalMultiplier += orbMultiplier;
      finalWin = baseWin * state.olympusTotalMultiplier;
      elements.olympusMessage.textContent = `كرة مضاعفة +×${orbMultiplier}! المضاعف الكلي ×${state.olympusTotalMultiplier}`;
      audio.play("thunder");
      await wait(650);
    } else {
      finalWin = baseWin * orbMultiplier;
      elements.olympusMessage.textContent = `مضاعف أوليمبوس ×${orbMultiplier} رفع الفوز!`;
      audio.play("thunder");
      await wait(650);
    }
  } else if (usingFreeSpin && baseWin > 0 && state.olympusTotalMultiplier > 1) {
    finalWin = baseWin * state.olympusTotalMultiplier;
  }

  if (scatterCount >= 4) {
    const awarded = 10 + (scatterCount - 4) * 5;
    state.olympusFreeSpins += awarded;
    if (!usingFreeSpin) state.olympusTotalMultiplier = 1;
    elements.olympusMessage.textContent = `${scatterCount} رموز خاصة! ربحت ${awarded} لفات مجانية.`;
    audio.play("bigWin");
  }

  if (!usingFreeSpin && state.olympusFreeSpins === 0) state.olympusTotalMultiplier = 1;
  if (usingFreeSpin && state.olympusFreeSpins === 0 && scatterCount < 4) {
    // يبقى المضاعف ظاهراً حتى تبدأ جولة مدفوعة جديدة.
  }

  if (finalWin > 0) {
    credit(finalWin, usingFreeSpin ? "فوز لفة مجانية في أوليمبوس" : "فوز بوابة أوليمبوس");
    if (scatterCount < 4) {
      elements.olympusMessage.textContent = `فزت بـ ${formatCoins(finalWin)} عملة${cascadeCount ? ` بعد ${cascadeCount} تتابع` : ""}.`;
    }
    audio.play(finalWin >= bet * 25 ? "bigWin" : "win"); burstParticles(document.querySelector("#panel-olympus"));
    addChat("Dream", `فاز لاعب بـ ${formatCoins(finalWin)} عملة في أوليمبوس`, true);
  } else {
    if (scatterCount < 4) elements.olympusMessage.textContent = "لا فوز هذه المرة. جرّب تدويرة أخرى.";
    audio.play("lose");
    addHistory("أوليمبوس بلا فوز", 0);
  }

  renderWallet();
  elements.olympusSpin.textContent = state.olympusFreeSpins > 0 ? `لفة مجانية (${state.olympusFreeSpins})` : "تدوير";
  elements.olympusSpin.disabled = false;
  busy.olympus = false;
}

elements.olympusSpin.addEventListener("click", playOlympus);

/* ---------- حفلة الفواكه ---------- */
const fruitPartyFruits = [
  { id: "orange", name: "برتقال", icon: "orange", multiplier: 5 },
  { id: "lemon", name: "ليمون", icon: "lemon", multiplier: 5 },
  { id: "grape", name: "عنب", icon: "grape", multiplier: 5 },
  { id: "apple", name: "تفاح", icon: "apple", multiplier: 5 },
  { id: "strawberry", name: "فراولة", icon: "strawberry", multiplier: 10 },
  { id: "mango", name: "مانجو", icon: "mango", multiplier: 15 },
  { id: "watermelon", name: "بطيخ", icon: "watermelon", multiplier: 25 },
  { id: "cherry", name: "كرز", icon: "cherry", multiplier: 45 }
];
const selectedFruits = new Set(["strawberry", "watermelon"]);

function renderFruitParty(lightIndex = -1, winnerId = null, botBets = {}) {
  elements.fruitGrid.replaceChildren();
  fruitPartyFruits.forEach((fruit, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `fruit-tile${selectedFruits.has(fruit.id) ? " selected" : ""}${index === lightIndex ? " light" : ""}${fruit.id === winnerId ? " winner" : ""}`;
    button.disabled = busy.fruitParty;
    button.setAttribute("aria-pressed", String(selectedFruits.has(fruit.id)));
    button.setAttribute("aria-label", `${fruit.name} مضاعف ${fruit.multiplier}`);
    if (botBets[fruit.id]) {
      const badge = document.createElement("span");
      badge.className = "fruit-bet-badge";
      badge.textContent = formatCoins(botBets[fruit.id]);
      button.append(badge);
    }
    const icon = document.createElement("span");
    icon.className = "fruit-icon";
    icon.innerHTML = fruitSvg(fruit.icon);
    const name = document.createElement("strong");
    name.textContent = fruit.name;
    const multiplier = document.createElement("small");
    multiplier.textContent = `×${fruit.multiplier}`;
    button.append(icon, name, multiplier);
    button.addEventListener("click", async () => {
      if (busy.fruitParty) return;
      await audio.ensure();
      if (selectedFruits.has(fruit.id)) selectedFruits.delete(fruit.id);
      else if (selectedFruits.size >= 6) {
        showToast("تقدر تختار حتى 6 فواكه فقط");
        return;
      } else selectedFruits.add(fruit.id);
      audio.play("chip");
      renderFruitParty();
      updateFruitMessage();
    });
    elements.fruitGrid.append(button);
  });
}

function updateFruitMessage() {
  const total = selectedFruits.size * state.bet;
  elements.fruitMessage.textContent = selectedFruits.size
    ? `اخترت ${selectedFruits.size} فواكه. مجموع الرهان ${formatCoins(total)} عملة.`
    : "اختر فاكهة واحدة على الأقل.";
}

async function playFruitParty() {
  if (busy.fruitParty) return;
  await audio.ensure();
  if (!selectedFruits.size) {
    showToast("اختر فاكهة أولاً");
    return;
  }
  const betPerFruit = state.bet;
  const totalBet = betPerFruit * selectedFruits.size;
  if (!debit(totalBet, "رهان حفلة الفواكه")) return;

  busy.fruitParty = true;
  elements.fruitStart.disabled = true;
  const botBets = {};
  fruitPartyFruits.forEach((fruit) => {
    if (randomInt(100) < 72) botBets[fruit.id] = BET_OPTIONS[randomInt(BET_OPTIONS.length)] * (1 + randomInt(4));
  });
  renderFruitParty(-1, null, botBets);
  audio.play("chip");

  for (let seconds = 10; seconds >= 1; seconds -= 1) {
    elements.fruitTimer.textContent = `${seconds} ث`;
    elements.fruitMessage.textContent = `الرهانات مفتوحة... الجولة تبدأ بعد ${seconds} ثوانٍ`;
    if (seconds <= 3) audio.play("tick");
    await wait(1000);
  }

  elements.fruitTimer.textContent = "يدور";
  elements.fruitMessage.textContent = "الضوء يدور حول الفواكه...";
  audio.play("spin");

  const winner = weightedPick(fruitPartyFruits.map((fruit) => ({
    ...fruit,
    weight: Math.max(2, Math.round(180 / fruit.multiplier))
  })));
  const winnerIndex = fruitPartyFruits.findIndex((fruit) => fruit.id === winner.id);
  const steps = 30 + randomInt(9);
  const startIndex = ((winnerIndex - (steps % 8)) + 8) % 8;
  for (let step = 0; step <= steps; step += 1) {
    const index = (startIndex + step) % 8;
    renderFruitParty(index, null, botBets);
    if (step % 3 === 0) audio.play("tick");
    const progress = step / steps;
    await wait(55 + Math.pow(progress, 2.4) * 260);
  }

  renderFruitParty(winnerIndex, winner.id, botBets);
  elements.fruitTimer.textContent = "انتهت";
  const won = selectedFruits.has(winner.id);
  if (won) {
    const prize = betPerFruit * winner.multiplier;
    credit(prize, `فوز حفلة الفواكه ${winner.name}`);
    elements.fruitMessage.textContent = `${winner.name} فازت! ربحت ${formatCoins(prize)} عملة ×${winner.multiplier}.`;
    audio.play(prize >= totalBet * 5 ? "bigWin" : "win"); burstParticles(document.querySelector("#panel-fruitParty"));
    addChat("Dream", `حفلة الفواكه وقفت على ${winner.name}`, true);
  } else {
    elements.fruitMessage.textContent = `${winner.name} هي النتيجة. ما كانتش ضمن اختياراتك.`;
    audio.play("lose");
    addHistory(`حفلة الفواكه: ${winner.name}`, 0);
  }

  await wait(900);
  busy.fruitParty = false;
  elements.fruitStart.disabled = false;
  elements.fruitTimer.textContent = "جاهز";
  renderFruitParty();
}

elements.fruitStart.addEventListener("click", playFruitParty);

/* ---------- فاكهة الحظ ---------- */
const luckySegments = [
  { id: "watermelon", label: "بطيخ", icon: "watermelon", multiplier: 2 },
  { id: "seventySeven", label: "77", icon: "77", multiplier: 8 },
  { id: "plum", label: "برقوق", icon: "plum", multiplier: 2 },
  { id: "watermelon", label: "بطيخ", icon: "watermelon", multiplier: 2 },
  { id: "plum", label: "برقوق", icon: "plum", multiplier: 2 },
  { id: "watermelon", label: "بطيخ", icon: "watermelon", multiplier: 2 },
  { id: "seventySeven", label: "77", icon: "77", multiplier: 8 },
  { id: "plum", label: "برقوق", icon: "plum", multiplier: 2 }
];
let luckyChoice = "watermelon";
let luckyRotation = 0;

elements.luckyChoices.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-lucky-choice]");
  if (!button || busy.luckyFruit) return;
  await audio.ensure();
  luckyChoice = button.dataset.luckyChoice;
  document.querySelectorAll("[data-lucky-choice]").forEach((item) => item.classList.toggle("active", item === button));
  elements.luckyChoiceLabel.textContent = luckyChoice === "watermelon" ? "بطيخ" : luckyChoice === "plum" ? "برقوق" : "77";
  audio.play("chip");
});

async function playLuckyFruit() {
  if (busy.luckyFruit) return;
  await audio.ensure();
  const bet = state.bet;
  if (!debit(bet, "رهان فاكهة الحظ")) return;

  busy.luckyFruit = true;
  elements.luckySpin.disabled = true;
  elements.luckyMessage.textContent = "العجلة تدور...";
  audio.play("spin");

  const resultId = weightedPick([
    { id: "watermelon", weight: 42 },
    { id: "plum", weight: 42 },
    { id: "seventySeven", weight: 16 }
  ]).id;
  const possibleIndexes = luckySegments.map((segment, index) => segment.id === resultId ? index : -1).filter((index) => index >= 0);
  const segmentIndex = possibleIndexes[randomInt(possibleIndexes.length)];
  const currentMod = ((luckyRotation % 360) + 360) % 360;
  const desiredMod = (360 - segmentIndex * 45) % 360;
  const delta = ((desiredMod - currentMod) + 360) % 360;
  luckyRotation += 5 * 360 + delta;
  elements.luckyWheel.style.transform = `rotate(${luckyRotation}deg)`;
  await wait(3500);
  audio.play("reelStop");

  const result = luckySegments[segmentIndex];
  let prize = 0;
  let bonusText = "";
  if (luckyChoice === result.id) prize = bet * result.multiplier;
  if (result.id === "seventySeven" && luckyChoice !== "seventySeven" && randomInt(100) < 35) {
    const bonusFruit = randomInt(2) === 0 ? "watermelon" : "plum";
    if (bonusFruit === luckyChoice) {
      prize += bet * 2;
      bonusText = ` ومعها فاكهة إضافية ${bonusFruit === "watermelon" ? "بطيخ" : "برقوق"}!`;
    }
  }

  if (prize > 0) {
    credit(prize, `فوز فاكهة الحظ ${result.label}`);
    elements.luckyMessage.textContent = `وقفت على ${result.label}${bonusText} ربحت ${formatCoins(prize)} عملة.`;
    audio.play(result.id === "seventySeven" ? "bigWin" : "win"); burstParticles(document.querySelector("#panel-luckyFruit"));
  } else {
    elements.luckyMessage.textContent = `وقفت على ${result.label}. حظ أوفر في الجولة الجاية.`;
    audio.play("lose");
    addHistory(`فاكهة الحظ: ${result.label}`, 0);
  }

  busy.luckyFruit = false;
  elements.luckySpin.disabled = false;
}

elements.luckySpin.addEventListener("click", playLuckyFruit);

/* ---------- الأصلية 777 ---------- */
const classicSymbols = [
  { id: "seven", icon: "7", weight: 4, triple: 50 },
  { id: "diamond", icon: "gem", weight: 7, triple: 25 },
  { id: "bell", icon: "bell", weight: 12, triple: 15 },
  { id: "cherry", icon: "cherry", weight: 18, triple: 10 },
  { id: "lemon", icon: "lemon", weight: 20, triple: 7 },
  { id: "grape", icon: "grape", weight: 20, triple: 6 },
  { id: "orange", icon: "orange", weight: 22, triple: 5 },
  { id: "coin", icon: "coin", weight: 10, triple: 18 }
];
const classicById = Object.fromEntries(classicSymbols.map((symbol) => [symbol.id, symbol]));

function randomClassicSymbol() {
  return weightedPick(classicSymbols);
}

function renderClassic(grid, winning = new Set(), spinning = false) {
  elements.classicReels.replaceChildren();
  for (let col = 0; col < 3; col += 1) {
    const reel = document.createElement("div");
    reel.className = `reel${spinning ? " spinning" : ""}`;
    for (let row = 0; row < 3; row += 1) {
      const index = row * 3 + col;
      const cell = document.createElement("div");
      cell.className = `reel-cell${row === 1 ? " center" : ""}${winning.has(index) ? " win" : ""}`;
      cell.innerHTML = classicSvg(grid[index].icon);
      reel.append(cell);
    }
    elements.classicReels.append(reel);
  }
}

async function playClassic777() {
  if (busy.classic777) return;
  await audio.ensure();
  const bet = state.bet;
  if (!debit(bet, "رهان الأصلية 777")) return;

  busy.classic777 = true;
  elements.classicSpin.disabled = true;
  state.jackpot += Math.max(1, Math.round(bet * 0.02));
  renderWallet();
  elements.classicMessage.textContent = "البكرات تدور...";
  audio.play("spin");

  const finalGrid = Array.from({ length: 9 }, randomClassicSymbol);
  const started = Date.now();
  while (Date.now() - started < 1250) {
    renderClassic(Array.from({ length: 9 }, randomClassicSymbol), new Set(), true);
    audio.play("tick");
    await wait(95);
  }
  renderClassic(finalGrid);
  audio.play("reelStop");
  await wait(220);

  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 4, 8], [6, 4, 2]
  ];
  let prize = 0;
  const winning = new Set();
  let jackpotWon = false;

  lines.forEach((line) => {
    const [a, b, c] = line.map((index) => finalGrid[index]);
    if (a.id === b.id && b.id === c.id) {
      prize += bet * a.triple;
      line.forEach((index) => winning.add(index));
      if (a.id === "seven" && line[0] === 3) jackpotWon = true;
    }
  });

  // زوج على الخط الأوسط يعطي فوزاً صغيراً حتى لا تكون الجولات جافة.
  if (!prize && finalGrid[3].id === finalGrid[4].id) {
    prize = bet * 2;
    winning.add(3); winning.add(4);
  }

  renderClassic(finalGrid, winning);
  if (jackpotWon) {
    const jackpotPrize = state.jackpot;
    prize += jackpotPrize;
    state.jackpot = 25000;
    credit(prize, "جاكبوت الأصلية 777");
    elements.classicMessage.textContent = `777 على الخط الأوسط! فتحت الجاكبوت وربحت ${formatCoins(prize)} عملة`;
    audio.play("bigWin");
    addChat("Dream", `انفتح جاكبوت 777 بقيمة ${formatCoins(jackpotPrize)} عملة!`, true);
  } else if (prize > 0) {
    credit(prize, "فوز الأصلية 777");
    elements.classicMessage.textContent = `خط فائز! ربحت ${formatCoins(prize)} عملة.`;
    audio.play(prize >= bet * 20 ? "bigWin" : "win"); burstParticles(document.querySelector("#panel-classic777"));
  } else {
    elements.classicMessage.textContent = "لا خط فائز هذه المرة. الجاكبوت يكبر مع كل تدويرة.";
    audio.play("lose");
    addHistory("الأصلية 777 بلا فوز", 0);
  }

  renderWallet();
  busy.classic777 = false;
  elements.classicSpin.disabled = false;
}

elements.classicSpin.addEventListener("click", playClassic777);

/* ---------- دورة حياة الصوت والصفحة ---------- */
async function unlockAudioFromGesture() {
  if (document.visibilityState !== "visible") return;
  if (!audio.context || audio.resumeOnInteraction || audio.context.state === "suspended") {
    await audio.ensure();
  }
}

window.addEventListener("pointerdown", unlockAudioFromGesture, { passive: true });
window.addEventListener("keydown", unlockAudioFromGesture);
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState === "hidden") {
    stopMicrophone(false);
    await audio.suspendForHiddenPage();
  } else {
    audio.resumeOnInteraction = true;
    audio.setStatus("المس الشاشة لاستئناف الصوت");
  }
});
window.addEventListener("pagehide", () => {
  stopMicrophone(false);
  audio.stopLongVoices();
  if (audio.context && audio.context.state === "running") {
    audio.context.suspend().catch(() => {});
  }
});

/* ---------- البداية ---------- */
const giftPhoto = document.querySelector("#giftPhoto");
if (giftPhoto && window.DREAM_ART) giftPhoto.src = window.DREAM_ART.olympus;
document.querySelectorAll("[data-wheel-icon]").forEach((el)=>{ el.innerHTML = gameSymbol(el.dataset.wheelIcon); });
document.querySelectorAll("[data-choice-icon]").forEach((el)=>{ el.innerHTML = gameSymbol(el.dataset.choiceIcon); });
renderActiveRoom();
renderBetOptions();
renderWallet();
renderHistory();
renderOlympus(randomOlympusGrid());
renderFruitParty();
updateFruitMessage();
renderClassic(Array.from({ length: 9 }, randomClassicSymbol));
elements.olympusSpin.textContent = state.olympusFreeSpins > 0 ? `لفة مجانية (${state.olympusFreeSpins})` : "تدوير";
setMicButtons(false);
