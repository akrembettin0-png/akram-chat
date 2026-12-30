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
  classicReels: $("#classicReels"), classicSpin: $("#classicSpinButton"), classicMessage: $("#classicMessage"), jackpot: $("#jackpotValue")
};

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

/* ---------- الغرفة والدردشة والهدية ---------- */
const seats = [
  ["أكرم", "صاحب الغرفة", "أ", "#7c3aed", "#ec4899", true],
  ["ليان", "مشرفة", "ل", "#db2777", "#f59e0b", false],
  ["يوسف", "متحدث", "ي", "#0891b2", "#2563eb", true],
  ["سارة", "متحدثة", "س", "#059669", "#84cc16", false],
  ["أمين", "متحدث", "أ", "#ea580c", "#dc2626", false],
  ["نور", "متحدثة", "ن", "#9333ea", "#db2777", true],
  ["كريم", "متحدث", "ك", "#0f766e", "#22d3ee", false],
  ["مقعد فارغ", "اطلب الميك", "+", "#334155", "#64748b", false]
];

function renderSeats() {
  elements.seats.replaceChildren();
  seats.forEach(([name, role, initial, colorA, colorB, speaking]) => {
    const seat = document.createElement("div");
    seat.className = `seat${speaking ? " speaking" : ""}`;
    const avatar = document.createElement("div");
    avatar.className = "seat-avatar";
    avatar.style.setProperty("--seat-a", colorA);
    avatar.style.setProperty("--seat-b", colorB);
    avatar.textContent = initial;
    const mic = document.createElement("span");
    mic.className = "seat-mic";
    mic.textContent = name === "مقعد فارغ" ? "＋" : "🎙";
    avatar.append(mic);
    const label = document.createElement("span");
    label.className = "seat-name";
    label.textContent = name;
    const roleEl = document.createElement("span");
    roleEl.className = "seat-role";
    roleEl.textContent = role;
    seat.append(avatar, label, roleEl);
    elements.seats.append(seat);
  });
}

function addChat(name, text, system = false) {
  const line = document.createElement("div");
  line.className = `chat-line${system ? " system" : ""}`;
  const strong = document.createElement("strong");
  strong.textContent = `${name}: `;
  line.append(strong, document.createTextNode(text));
  elements.chatMessages.append(line);
  while (elements.chatMessages.children.length > 40) elements.chatMessages.firstElementChild.remove();
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}

function seedChat() {
  addChat("Dream", "مرحباً بك في غرفة ليلة النجوم ✨", true);
  addChat("ليان", "الألعاب تحت الغرفة، جرّب حفلة الفواكه معانا 🍓");
  addChat("يوسف", "الهدية الجديدة قوية بزاف!");
}

elements.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = elements.chatInput.value.trim();
  if (!text) return;
  await audio.ensure();
  addChat("أنت", text);
  elements.chatInput.value = "";
  audio.play("click");
  window.setTimeout(() => addChat("نور", "وصلت رسالتك، مرحباً بيك في الغرفة 🌙"), 750);
});

elements.raiseHand.addEventListener("click", async () => {
  await audio.ensure();
  audio.play("chip");
  addChat("Dream", "رفعت يدك لطلب الميكروفون ✋", true);
  showToast("تم إرسال طلب الميك داخل النموذج");
});

elements.giftButton.addEventListener("click", async () => {
  if (busy.gift) return;
  await audio.ensure();
  if (!debit(100, "هدية نجمة Dream")) return;
  busy.gift = true;
  elements.giftButton.disabled = true;
  elements.giftOverlay.hidden = false;
  elements.giftOverlay.setAttribute("aria-hidden", "false");
  addChat("Dream", "أرسلت هدية نجمة Dream إلى الغرفة ✨", true);
  audio.play("gift");
  await wait(3850);
  elements.giftOverlay.hidden = true;
  elements.giftOverlay.setAttribute("aria-hidden", "true");
  elements.giftButton.disabled = false;
  busy.gift = false;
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
    addChat("Dream", "بدأت اختبار الميكروفون محلياً 🎙", true);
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
  elements.soundIcon.textContent = next ? "🔊" : "🔇";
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
  { id: "crown", icon: "👑", weight: 5, pays: [10, 25, 50] },
  { id: "bolt", icon: "⚡", weight: 8, pays: [2.5, 10, 25] },
  { id: "gem", icon: "💎", weight: 11, pays: [2, 5, 15] },
  { id: "vase", icon: "🏺", weight: 14, pays: [1.5, 2, 12] },
  { id: "trident", icon: "🔱", weight: 16, pays: [1, 1.5, 10] },
  { id: "moon", icon: "🌙", weight: 18, pays: [0.8, 1.2, 8] },
  { id: "star", icon: "⭐", weight: 20, pays: [0.5, 1, 5] }
];
const olympusById = Object.fromEntries(olympusSymbols.map((symbol) => [symbol.id, symbol]));

function randomOlympusCell() {
  const roll = randomInt(1000);
  if (roll < 18) return { type: "scatter", id: "scatter", icon: "🌠" };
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
    div.textContent = cell.icon;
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
    winningSymbols.push(`${olympusById[id].icon}×${indexes.length}`);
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
  elements.olympusMessage.textContent = usingFreeSpin ? "لفة مجانية... البرق يقترب ⚡" : "تدور بوابة أوليمبوس...";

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
    elements.olympusMessage.textContent = `🌠 ${scatterCount} رموز خاصة! ربحت ${awarded} لفات مجانية.`;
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
    audio.play(finalWin >= bet * 25 ? "bigWin" : "win");
    addChat("Dream", `فاز لاعب بـ ${formatCoins(finalWin)} عملة في أوليمبوس ⚡`, true);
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
  { id: "orange", name: "برتقال", icon: "🍊", multiplier: 5 },
  { id: "lemon", name: "ليمون", icon: "🍋", multiplier: 5 },
  { id: "grape", name: "عنب", icon: "🍇", multiplier: 5 },
  { id: "apple", name: "تفاح", icon: "🍎", multiplier: 5 },
  { id: "strawberry", name: "فراولة", icon: "🍓", multiplier: 10 },
  { id: "mango", name: "مانجو", icon: "🥭", multiplier: 15 },
  { id: "watermelon", name: "بطيخ", icon: "🍉", multiplier: 25 },
  { id: "cherry", name: "كرز", icon: "🍒", multiplier: 45 }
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
    icon.textContent = fruit.icon;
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
    credit(prize, `فوز حفلة الفواكه ${winner.icon}`);
    elements.fruitMessage.textContent = `${winner.icon} ${winner.name} فازت! ربحت ${formatCoins(prize)} عملة ×${winner.multiplier}.`;
    audio.play(prize >= totalBet * 5 ? "bigWin" : "win");
    addChat("Dream", `حفلة الفواكه وقفت على ${winner.icon} ${winner.name}`, true);
  } else {
    elements.fruitMessage.textContent = `${winner.icon} ${winner.name} هي النتيجة. ما كانتش ضمن اختياراتك.`;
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
  { id: "watermelon", label: "بطيخ", icon: "🍉", multiplier: 2 },
  { id: "seventySeven", label: "77", icon: "77", multiplier: 8 },
  { id: "plum", label: "برقوق", icon: "🫐", multiplier: 2 },
  { id: "watermelon", label: "بطيخ", icon: "🍉", multiplier: 2 },
  { id: "plum", label: "برقوق", icon: "🫐", multiplier: 2 },
  { id: "watermelon", label: "بطيخ", icon: "🍉", multiplier: 2 },
  { id: "seventySeven", label: "77", icon: "77", multiplier: 8 },
  { id: "plum", label: "برقوق", icon: "🫐", multiplier: 2 }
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
      bonusText = ` ومعها فاكهة إضافية ${bonusFruit === "watermelon" ? "🍉" : "🫐"}!`;
    }
  }

  if (prize > 0) {
    credit(prize, `فوز فاكهة الحظ ${result.icon}`);
    elements.luckyMessage.textContent = `وقفت على ${result.icon} ${result.label}${bonusText} ربحت ${formatCoins(prize)} عملة.`;
    audio.play(result.id === "seventySeven" ? "bigWin" : "win");
  } else {
    elements.luckyMessage.textContent = `وقفت على ${result.icon} ${result.label}. حظ أوفر في الجولة الجاية.`;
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
  { id: "diamond", icon: "💎", weight: 7, triple: 25 },
  { id: "bell", icon: "🔔", weight: 12, triple: 15 },
  { id: "cherry", icon: "🍒", weight: 18, triple: 10 },
  { id: "lemon", icon: "🍋", weight: 20, triple: 7 },
  { id: "grape", icon: "🍇", weight: 20, triple: 6 },
  { id: "orange", icon: "🍊", weight: 22, triple: 5 }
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
      cell.textContent = grid[index].icon;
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
    elements.classicMessage.textContent = `777 على الخط الأوسط! فتحت الجاكبوت وربحت ${formatCoins(prize)} عملة 🎉`;
    audio.play("bigWin");
    addChat("Dream", `انفتح جاكبوت 777 بقيمة ${formatCoins(jackpotPrize)} عملة!`, true);
  } else if (prize > 0) {
    credit(prize, "فوز الأصلية 777");
    elements.classicMessage.textContent = `خط فائز! ربحت ${formatCoins(prize)} عملة.`;
    audio.play(prize >= bet * 20 ? "bigWin" : "win");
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
renderSeats();
seedChat();
renderBetOptions();
renderWallet();
renderHistory();
renderOlympus(randomOlympusGrid());
renderFruitParty();
updateFruitMessage();
renderClassic(Array.from({ length: 9 }, randomClassicSymbol));
elements.olympusSpin.textContent = state.olympusFreeSpins > 0 ? `لفة مجانية (${state.olympusFreeSpins})` : "تدوير";
setMicButtons(false);
