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

const DREAM_TRACKS = {
  // أوليمبوس: ري مينور ملحمي، كورال/وتريات واسعة، هارب، طبول عميقة ونحاسيات.
  olympus: {
    bpm: 90, root: 50, wave: "sawtooth", filter: 1650, swing: 0.015, chorusRate: 0.22,
    chords: [[0,3,7,14],[-4,0,3,10],[-2,2,5,12],[-5,-1,2,10],[0,3,7,15],[3,7,10,14],[5,8,12,17],[-2,2,5,9]],
    melody: [12,null,15,null,19,null,17,15, 14,null,12,null,10,null,12,null, 15,null,19,null,22,null,19,17, 15,null,14,null,12,null,null,null,
             12,null,15,null,19,null,22,19, 17,null,15,null,14,null,15,null, 19,null,17,null,15,null,14,12, 10,null,7,null,12,null,null,null],
    bass: [0,null,null,null,null,null,7,null,0,null,null,null,10,null,7,null],
    arp: [0,7,12,15,19,15,12,7], kick: [0,8,11], snare: [12], hat: [4,12], stab: [0,10]
  },
  // حفلة الفواكه: دو ماجور مرح راقٍ، ماريمبا/بيانو لامع، باس متزامن وتصفيق.
  fruitParty: {
    bpm: 124, root: 48, wave: "triangle", filter: 3400, swing: 0.045, chorusRate: 0.42,
    chords: [[0,4,7,11],[9,12,16,19],[5,9,12,16],[7,11,14,17],[0,4,7,14],[9,12,16,21],[5,9,12,19],[7,11,14,19]],
    melody: [12,16,19,16,21,19,16,14, 16,19,21,24,21,19,16,14, 17,21,24,21,19,17,16,17, 19,17,16,14,12,14,16,null,
             12,16,19,21,24,21,19,16, 21,24,26,24,21,19,17,19, 17,21,24,21,19,17,16,14, 16,14,12,14,16,null,19,null],
    bass: [0,null,7,12,null,7,null,10,0,null,7,12,14,null,16,14],
    arp: [12,16,19,24,19,16], kick: [0,4,8,12], snare: [4,12], hat: [2,6,10,14,15], stab: [3,11]
  },
  // فاكهة الحظ: صول مينور مشوّق، نقرات وترية مقطوفة، نبض غير منتظم وصمت محسوب.
  luckyFruit: {
    bpm: 110, root: 43, wave: "triangle", filter: 2050, swing: 0.025, chorusRate: 0.28,
    chords: [[0,3,7,10],[0,3,7,14],[-2,2,5,9],[1,5,8,12],[0,3,7,10],[5,8,12,15],[-4,0,3,7],[-2,2,5,10]],
    melody: [12,null,null,15,null,14,null,12, null,10,null,12,null,null,7,null, 12,null,null,15,null,19,null,17, null,15,null,14,null,12,null,10,null,
             12,null,15,null,17,null,15,14, 12,null,null,10,null,12,null,7, 15,null,null,14,null,12,null,10, 7,null,10,null,12,null,null,null],
    bass: [0,null,null,10,null,null,0,null,12,null,null,10,null,7,null,5,null],
    arp: [12,15,19,15], kick: [0,3,8,11], snare: [6,14], hat: [2,5,10,13], stab: [6,14]
  },
  // 777: سي بيمول جاز/كازينو فخم، سوينغ، باس ماشٍ، نحاسيات وريد هات.
  classic777: {
    bpm: 102, root: 46, wave: "triangle", filter: 2850, swing: 0.11, chorusRate: 0.34,
    chords: [[0,4,7,11],[2,5,9,12],[5,9,12,16],[7,11,14,17],[4,7,11,14],[9,12,16,19],[2,5,9,14],[7,11,14,21]],
    melody: [12,null,16,19,null,22,19,16, 14,null,17,21,null,19,17,14, 17,null,21,24,null,26,24,21, 19,16,14,12,null,14,16,null,
             12,null,16,19,22,null,21,19, 17,null,21,24,26,null,24,21, 22,null,19,17,16,null,17,19, 21,19,16,14,12,null,null,null],
    bass: [0,null,4,null,7,null,11,null,12,null,11,null,7,null,4,null],
    arp: [12,16,19,23,19,16], kick: [0,7,8], snare: [4,12], hat: [0,2,4,6,8,10,12,14], stab: [0,7,10]
  }
};

class DreamAudioEngine {
  constructor(statusElement) {
    this.statusElement = statusElement;
    this.context = null; this.masterGain = null; this.musicGain = null; this.gameGain = null;
    this.musicBus = null; this.sfxBus = null; this.musicFilter = null; this.compressor = null;
    this.reverb = null; this.delay = null; this.noiseBuffer = null;
    this.enabled = true; this.musicEnabled = true; this.sfxEnabled = true;
    this.volume = 0.72; this.musicVolume = 0.55;
    this.gameMusicMuted = { olympus:false, fruitParty:false, luckyFruit:false, classic777:false };
    this.gameSfxMuted = { olympus:false, fruitParty:false, luckyFruit:false, classic777:false };
    this.currentGame = null; this.currentTrack = null; this.activeMusicGame = null; this.musicFadeTimer = null;
    this.intensity = 0.28; this.baseIntensity = 0.28; this.intensityTimer = null;
    this.ducked = false; this.schedulerTimer = null; this.nextStepTime = 0; this.stepIndex = 0;
    this.musicWasPlaying = false; this.crossfade = 1;
    this.activeVoices = new Set(); this.longVoices = new Set(); this.musicVoices = new Set();
    this.resumeOnInteraction = false; this.failed = false;
    try {
      const saved = JSON.parse(window.localStorage.getItem("dream-audio-settings-v2") || "null");
      if (saved) {
        this.enabled = saved.enabled !== false; this.musicEnabled = saved.musicEnabled !== false;
        this.sfxEnabled = saved.sfxEnabled !== false;
        this.volume = Math.max(0, Math.min(1, Number(saved.volume ?? this.volume)));
        this.musicVolume = Math.max(0, Math.min(1, Number(saved.musicVolume ?? this.musicVolume)));
        Object.keys(this.gameMusicMuted).forEach((k)=>{
          const legacy = saved.gameMuted ? Boolean(saved.gameMuted[k]) : false;
          this.gameMusicMuted[k] = saved.gameMusicMuted ? Boolean(saved.gameMusicMuted[k]) : legacy;
          this.gameSfxMuted[k] = saved.gameSfxMuted ? Boolean(saved.gameSfxMuted[k]) : legacy;
        });
      }
    } catch (_) {}
  }
  saveSettings() {
    try { window.localStorage.setItem("dream-audio-settings-v2", JSON.stringify({
      enabled:this.enabled, musicEnabled:this.musicEnabled, sfxEnabled:this.sfxEnabled,
      volume:this.volume, musicVolume:this.musicVolume, gameMusicMuted:this.gameMusicMuted, gameSfxMuted:this.gameSfxMuted
    })); } catch (_) {}
  }
  setStatus(text) { if (this.statusElement) this.statusElement.textContent = text; }
  isGameMusicMuted(game = this.currentGame) { return Boolean(this.gameMusicMuted[game]); }
  isGameSfxMuted(game = this.currentGame) { return Boolean(this.gameSfxMuted[game]); }
  isGameMuted(game = this.currentGame) { return this.isGameMusicMuted(game) && this.isGameSfxMuted(game); }
  async ensure() {
    if (this.failed) return false;
    try {
      if (!this.context) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) throw new Error("WebAudio غير مدعوم في هذا المتصفح");
        this.context = new AudioCtor({ latencyHint:"interactive" });
        const ctx = this.context;
        this.compressor = ctx.createDynamicsCompressor();
        Object.assign(this.compressor.threshold, { value:-16 }); this.compressor.knee.value = 18;
        this.compressor.ratio.value = 8; this.compressor.attack.value = 0.003; this.compressor.release.value = 0.18;
        this.masterGain = ctx.createGain(); this.musicGain = ctx.createGain(); this.gameGain = ctx.createGain();
        this.musicBus = ctx.createGain(); this.sfxBus = ctx.createGain();
        this.musicFilter = ctx.createBiquadFilter(); this.musicFilter.type = "lowpass"; this.musicFilter.frequency.value = 1800; this.musicFilter.Q.value = 0.4;
        this.musicBus.connect(this.musicFilter); this.musicFilter.connect(this.musicGain);
        this.sfxBus.connect(this.gameGain); this.musicGain.connect(this.masterGain); this.gameGain.connect(this.masterGain);
        this.masterGain.connect(this.compressor); this.compressor.connect(ctx.destination);
        // Reverb مولّد من ضجيج متناقص، بلا أي ملف خارجي.
        this.reverb = ctx.createConvolver(); this.reverb.buffer = this.makeImpulse(2.4, 2.6);
        const reverbGain = ctx.createGain(); reverbGain.gain.value = 0.32;
        this.reverb.connect(reverbGain); reverbGain.connect(this.masterGain);
        const musicSend = ctx.createGain(); musicSend.gain.value = 0.24; this.musicBus.connect(musicSend); musicSend.connect(this.reverb);
        const sfxSend = ctx.createGain(); sfxSend.gain.value = 0.18; this.sfxBus.connect(sfxSend); sfxSend.connect(this.reverb);
        // Delay موسيقي خفيف.
        this.delay = ctx.createDelay(1); this.delay.delayTime.value = 0.28;
        const feedback = ctx.createGain(); feedback.gain.value = 0.24;
        const delayFilter = ctx.createBiquadFilter(); delayFilter.type = "lowpass"; delayFilter.frequency.value = 2400;
        const delayGain = ctx.createGain(); delayGain.gain.value = 0.16;
        this.musicBus.connect(this.delay); this.delay.connect(delayFilter); delayFilter.connect(feedback); feedback.connect(this.delay);
        delayFilter.connect(delayGain); delayGain.connect(this.musicGain);
        // Chorus واسع بلا ملفات: تأخير قصير معدّل بـ LFO.
        this.chorusDelay = ctx.createDelay(0.08); this.chorusDelay.delayTime.value = 0.019;
        const chorusGain = ctx.createGain(); chorusGain.gain.value = 0.14;
        const chorusFilter = ctx.createBiquadFilter(); chorusFilter.type="lowpass"; chorusFilter.frequency.value=4200;
        this.musicBus.connect(this.chorusDelay); this.chorusDelay.connect(chorusFilter); chorusFilter.connect(chorusGain); chorusGain.connect(this.musicGain);
        this.chorusLfo = ctx.createOscillator(); this.chorusDepth = ctx.createGain();
        this.chorusLfo.frequency.value = 0.32; this.chorusDepth.gain.value = 0.0045;
        this.chorusLfo.connect(this.chorusDepth); this.chorusDepth.connect(this.chorusDelay.delayTime); this.chorusLfo.start();
        this.noiseBuffer = this.makeNoiseBuffer();
        this.applyGain(true);
        ctx.addEventListener("statechange", () => {
          if (!this.context) return;
          if (this.context.state === "running") this.setStatus(this.enabled ? "الموسيقى والصوت جاهزان" : "الصوت العام مكتوم");
          else if (document.visibilityState === "hidden") this.setStatus("الصوت متوقف مؤقتاً");
          else this.setStatus("المس الشاشة لتشغيل الصوت");
        });
      }
      if (this.context.state === "suspended" && document.visibilityState === "visible") await this.context.resume();
      this.resumeOnInteraction = false;
      // ensure() يفتح WebAudio فقط؛ لا يبدأ موسيقى أي لعبة أبداً.
      this.setStatus(this.enabled ? "الصوت جاهز — موسيقى اللعبة تبدأ عند دخولها" : "الصوت العام مكتوم");
      return this.context.state === "running";
    } catch (error) {
      console.warn("تعذر تشغيل محرك الصوت، ستستمر الواجهة بلا مؤثرات.", error);
      this.failed = true; this.setStatus("الصوت غير متاح في هذا المتصفح"); return false;
    }
  }
  makeNoiseBuffer() {
    const ctx = this.context, buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i=0;i<data.length;i+=1) data[i] = Math.random()*2-1;
    return buffer;
  }
  makeImpulse(duration, decay) {
    const ctx = this.context, rate = ctx.sampleRate, length = Math.floor(rate*duration);
    const buffer = ctx.createBuffer(2, length, rate);
    for (let ch=0;ch<2;ch+=1) { const d=buffer.getChannelData(ch);
      for (let i=0;i<length;i+=1) d[i]=(Math.random()*2-1)*Math.pow(1-i/length,decay); }
    return buffer;
  }
  applyGain(immediate=false) {
    if (!this.context || !this.masterGain) return;
    const now = this.context.currentTime;
    const master = this.enabled ? 0.92 : 0;
    const music = (this.activeMusicGame && this.currentTrack === this.activeMusicGame && this.musicEnabled && !this.isGameMusicMuted(this.currentTrack)) ? this.musicVolume * 0.44 * (this.ducked ? 0.32 : 1) * this.crossfade : 0;
    const sfx = (this.sfxEnabled && !this.isGameSfxMuted()) ? this.volume * 0.82 : 0;
    [[this.masterGain,master],[this.musicGain,music],[this.gameGain,sfx]].forEach(([node,value])=>{
      if (immediate) node.gain.setValueAtTime(value, now);
      else { node.gain.cancelScheduledValues(now); node.gain.setTargetAtTime(value, now, 0.035); }
    });
    if (this.musicFilter && this.currentTrack && DREAM_TRACKS[this.currentTrack]) {
      const track = DREAM_TRACKS[this.currentTrack];
      this.musicFilter.frequency.setTargetAtTime(track.filter * (0.72 + this.intensity*0.65), now, 0.12);
    }
  }
  setEnabled(enabled) { this.enabled=Boolean(enabled); if(!this.enabled) this.stopLongVoices(); this.saveSettings(); this.applyGain();
    this.setStatus(this.enabled ? (this.context?"الموسيقى والصوت جاهزان":"الصوت يبدأ بعد أول لمسة") : "الصوت العام مكتوم"); }
  setMusicEnabled(enabled) { this.musicEnabled=Boolean(enabled); this.saveSettings(); this.applyGain(); if(enabled && this.activeMusicGame) this.startMusic(); else if(!enabled) this.stopScheduler(); }
  setSfxEnabled(enabled) { this.sfxEnabled=Boolean(enabled); if(!enabled) this.stopLongVoices(); this.saveSettings(); this.applyGain(); }
  setVolume(value) { this.volume=Math.max(0,Math.min(1,Number(value)||0)); this.saveSettings(); this.applyGain(); }
  setMusicVolume(value) { this.musicVolume=Math.max(0,Math.min(1,Number(value)||0)); this.saveSettings(); this.applyGain(); }
  setGameMusicMuted(game, muted) {
    if (!(game in this.gameMusicMuted)) return;
    this.gameMusicMuted[game]=Boolean(muted); this.saveSettings();
    if (game===this.activeMusicGame) { this.applyGain(); if(!muted) this.startMusic(); else this.stopScheduler(); }
  }
  setGameSfxMuted(game, muted) {
    if (!(game in this.gameSfxMuted)) return;
    this.gameSfxMuted[game]=Boolean(muted); this.saveSettings();
    if (game===this.currentGame) { if(muted) this.stopLongVoices(); this.applyGain(); }
  }
  setGameMuted(game, muted) { this.setGameMusicMuted(game,muted); this.setGameSfxMuted(game,muted); }
  setDucked(ducked) { this.ducked=Boolean(ducked); this.applyGain(); }
  setIntensity(value, holdMs=0) {
    this.intensity=Math.max(0,Math.min(1,Number(value)||0)); this.applyGain();
    window.clearTimeout(this.intensityTimer);
    if (holdMs>0) this.intensityTimer=window.setTimeout(()=>{ this.intensity=this.baseIntensity; this.applyGain(); }, holdMs);
  }
  enterGame(game) {
    if (!DREAM_TRACKS[game]) return;
    const switching = this.activeMusicGame && this.activeMusicGame !== game;
    this.currentGame = game;
    this.activeMusicGame = game;
    window.clearTimeout(this.musicFadeTimer);
    if (switching && this.context) {
      // تلاشي قصير للموسيقى السابقة ثم بدء هوية اللعبة الجديدة.
      this.crossfade = 0.08; this.applyGain();
      this.musicFadeTimer = window.setTimeout(() => {
        if (this.activeMusicGame !== game) return;
        this.currentTrack = game; this.stepIndex = 0;
        if (this.context) this.nextStepTime = Math.max(this.nextStepTime, this.context.currentTime + 0.05);
        if (this.delay && this.context) this.delay.delayTime.setTargetAtTime(60/DREAM_TRACKS[game].bpm*0.75, this.context.currentTime, 0.08);
        if (this.chorusLfo && this.context) this.chorusLfo.frequency.setTargetAtTime(DREAM_TRACKS[game].chorusRate, this.context.currentTime, 0.1);
        this.crossfade = 1; this.applyGain(); this.startMusic();
      }, 180);
    } else {
      this.currentTrack = game; this.crossfade = 1; this.applyGain(); this.startMusic();
    }
  }
  leaveGame() {
    this.activeMusicGame = null;
    window.clearTimeout(this.musicFadeTimer);
    this.crossfade = 0; this.applyGain();
    this.musicFadeTimer = window.setTimeout(() => { if (!this.activeMusicGame) this.stopScheduler(); }, 260);
  }
  setCurrentGame(game) { this.enterGame(game); }
  startMusic() {
    if (!this.activeMusicGame || this.currentTrack !== this.activeMusicGame || !this.enabled || !this.musicEnabled || this.isGameMusicMuted(this.activeMusicGame)) return;
    if (!this.context || this.context.state!=="running" || this.schedulerTimer || document.visibilityState!=="visible") return;
    this.musicWasPlaying=true;
    this.nextStepTime=Math.max(this.nextStepTime, this.context.currentTime+0.06);
    const tick=()=>this.scheduleAhead();
    tick(); this.schedulerTimer=window.setInterval(tick,80);
  }
  stopScheduler() { if(this.schedulerTimer) window.clearInterval(this.schedulerTimer); this.schedulerTimer=null; }
  scheduleAhead() {
    if (!this.activeMusicGame || !this.currentTrack || !this.context || this.context.state!=="running") return;
    const track=DREAM_TRACKS[this.currentTrack], stepDur=60/track.bpm/4;
    let guard=0;
    while (this.nextStepTime < this.context.currentTime+0.30 && guard<6) {
      if (this.enabled && this.musicEnabled && !this.isGameMusicMuted(this.currentTrack)) {
        const swing=(this.stepIndex%2===1)?stepDur*track.swing:0;
        this.scheduleStep(this.stepIndex,this.nextStepTime+swing,track);
      }
      this.nextStepTime+=stepDur; this.stepIndex=(this.stepIndex+1)%128; guard+=1;
    }
    if (this.nextStepTime < this.context.currentTime) this.nextStepTime=this.context.currentTime+0.05;
  }
  midi(m) { return 440*Math.pow(2,(m-69)/12); }
  scheduleStep(step,time,track) {
    const bar=Math.floor(step/16)%track.chords.length, s=step%16, chord=track.chords[bar], root=track.root;
    const inten=this.intensity, beat=60/track.bpm;
    if (s===0) {
      // وسادة هارمونية ممتدة بفويسينغ واسع + جذر عميق، بدل أكورد قصير رخيص.
      chord.forEach((offset,i)=>this.musicNote(root+offset+(i>1?12:0),time,beat*4.05,track.wave,0.016+inten*0.017,0.42,i*6-9,"pad"));
      this.musicNote(root-12+chord[0],time,beat*3.6,"sine",0.045+inten*0.03,0.08,0,"sub");
    }
    // أربيجيو/هارب خفيف في أول كل بار، خطوة واحدة في كل مرة.
    if (inten>0.24 && s%4===0) {
      const arpNote=track.arp[(s/4)%track.arp.length];
      this.musicNote(root+12+chord[0]+arpNote,time,0.34,"sine",0.012+inten*0.016,0.004,(s-8)*2,"pluck");
    }
    const bass=track.bass[s];
    if (bass!==null && bass!==undefined) {
      const bassWave=this.currentTrack==="classic777"?"triangle":this.currentTrack==="luckyFruit"?"triangle":"sine";
      this.musicNote(root-12+chord[0]+bass,time,this.currentTrack==="classic777"?beat*0.92:0.3,bassWave,0.062+inten*0.04,0.007,0,"bass");
    }
    const melody=track.melody[step%64];
    if (melody!==null && melody!==undefined && (inten>0.14 || s%2===0)) {
      const leadType=this.currentTrack==="olympus"?"sawtooth":this.currentTrack==="luckyFruit"?"triangle":"triangle";
      this.musicNote(root+12+melody,time,this.currentTrack==="olympus"?0.52:0.3,leadType,0.026+inten*0.04,0.01,0,"lead");
      // خط مقابل فقط في ذروة الحماس وعلى ضربات مختارة، حتى لا تتكدس الأصوات.
      if (inten>0.72 && s%8===4) this.musicNote(root+19+melody,time+0.02,0.24,"sine",0.013,0.005,6,"pluck");
    }
    if (inten>0.18 && track.kick.includes(s)) this.drum("kick",time,0.14+inten*0.12);
    if (inten>0.32 && track.snare.includes(s)) this.drum(this.currentTrack==="fruitParty"?"clap":"snare",time,0.06+inten*0.065);
    if (inten>0.4 && track.hat.includes(s)) this.drum("hat",time,(s%4===2?0.032:0.02)+inten*0.028);
    if (inten>0.62 && track.stab.includes(s)) chord.slice(1,4).forEach((offset,i)=>this.musicNote(root+12+offset,time+i*0.012,0.26,"sawtooth",0.02,0.014,i*5-5,"brass"));
  }
  musicNote(midi,time,duration,type,volume,attack=0.01,detune=0,role="lead") {
    if (!this.context || this.musicVoices.size>=24) return;
    try {
      const gain=this.context.createGain(), filter=this.context.createBiquadFilter();
      const baseFilter=this.currentTrack==="luckyFruit"?2100:this.currentTrack==="olympus"?2800:3800;
      filter.type="lowpass"; filter.Q.value=0.65;
      filter.frequency.setValueAtTime(baseFilter*0.55,time);
      filter.frequency.exponentialRampToValueAtTime(baseFilter,time+Math.min(0.18,duration*0.4));
      filter.frequency.exponentialRampToValueAtTime(baseFilter*0.62,time+duration);
      // مغلف ADSR ناعم بدل قطع حاد.
      gain.gain.setValueAtTime(0.0001,time);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002,volume),time+attack);
      gain.gain.setTargetAtTime(volume*0.72,time+attack,Math.max(0.03,duration*0.18));
      gain.gain.setTargetAtTime(0.0001,time+Math.max(attack,duration*0.72),Math.max(0.025,duration*0.12));
      filter.connect(gain);
      if (this.context.createStereoPanner) {
        const pan=this.context.createStereoPanner(); pan.pan.value=Math.max(-0.42,Math.min(0.42,detune/28));
        gain.connect(pan); pan.connect(this.musicBus);
      } else gain.connect(this.musicBus);
      const layers = role==="pad" ? [[1,type,0.72,-7],[1,type,0.58,7],[2,"sine",0.16,0]]
        : role==="sub" ? [[1,"sine",1,0]]
        : role==="bass" ? [[1,type,0.9,0],[2,"sine",0.28,0],[3,"triangle",0.07,0]]
        : role==="pluck" ? [[1,"sine",0.9,0],[2,"triangle",0.34,2],[3.01,"sine",0.1,-2]]
        : role==="brass" ? [[1,"sawtooth",0.62,-4],[1,"sawtooth",0.52,5],[2,"triangle",0.2,0]]
        : this.currentTrack==="olympus" ? [[1,"sawtooth",0.72,0],[2,"triangle",0.22,4],[0.5,"sine",0.3,-3]]
        : this.currentTrack==="fruitParty" ? [[1,"triangle",0.9,0],[2,"sine",0.34,3],[3,"sine",0.08,-2]]
        : this.currentTrack==="luckyFruit" ? [[1,"triangle",0.92,0],[1.5,"sine",0.24,2],[2,"sine",0.18,-3]]
        : [[1,"triangle",0.9,0],[2,"sine",0.36,2],[4,"sine",0.07,-2]];
      const oscs=[];
      layers.forEach(([mult,wave,level,det])=>{
        const osc=this.context.createOscillator(), lg=this.context.createGain();
        osc.type=wave; osc.frequency.setValueAtTime(this.midi(midi)*mult,time); osc.detune.value=detune+det;
        lg.gain.value=level; osc.connect(lg); lg.connect(filter); oscs.push(osc);
        osc.start(time); osc.stop(time+duration+0.08);
      });
      // Vibrato خفيف للوتريات/النحاسيات في النغمات الطويلة.
      if (duration>0.3) {
        const lfo=this.context.createOscillator(), depth=this.context.createGain();
        lfo.frequency.value=this.currentTrack==="olympus"?4.6:5.4; depth.gain.setValueAtTime(0,time);
        depth.gain.linearRampToValueAtTime(5,time+Math.min(0.35,duration*0.6));
        lfo.connect(depth); oscs.forEach((o)=>depth.connect(o.detune)); lfo.start(time); lfo.stop(time+duration+0.05);
      }
      const voice={oscillator:oscs[0],gain}; this.musicVoices.add(voice);
      oscs[0].addEventListener("ended",()=>{this.musicVoices.delete(voice);try{filter.disconnect();gain.disconnect();}catch(_){}},{once:true});
    } catch (_) {}
  }
  drum(kind,time,volume) {
    if (!this.context) return;
    if (kind==="kick") {
      const osc=this.context.createOscillator(), gain=this.context.createGain();
      osc.type="sine"; osc.frequency.setValueAtTime(this.currentTrack==="luckyFruit"?150:118,time);
      osc.frequency.exponentialRampToValueAtTime(42,time+0.16);
      gain.gain.setValueAtTime(volume,time); gain.gain.exponentialRampToValueAtTime(0.0001,time+0.2);
      osc.connect(gain); gain.connect(this.musicBus); osc.start(time); osc.stop(time+0.22); return;
    }
    const src=this.context.createBufferSource(); src.buffer=this.noiseBuffer;
    const filter=this.context.createBiquadFilter(), gain=this.context.createGain();
    filter.type=kind==="hat"?"highpass":"bandpass"; filter.frequency.value=kind==="hat"?7200:kind==="clap"?1500:1900; filter.Q.value=kind==="clap"?1.6:0.8;
    const dur=kind==="hat"?0.045:kind==="clap"?0.13:0.11;
    gain.gain.setValueAtTime(volume,time); gain.gain.exponentialRampToValueAtTime(0.0001,time+dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.musicBus); src.start(time,Math.random()); src.stop(time+dur+0.02);
    if (kind==="clap") [0.018,0.036].forEach((d)=>this.drum("snare",time+d,volume*0.45));
  }
  stopVoice(voice) {
    if(!voice) return;
    try { const now=this.context?this.context.currentTime:0;
      voice.gain.gain.cancelScheduledValues(now); voice.gain.gain.setTargetAtTime(0.0001,now,0.015);
      voice.oscillator.stop(now+0.06);
    } catch(_){}
    this.activeVoices.delete(voice); this.longVoices.delete(voice);
  }
  stopLongVoices(){ [...this.longVoices].forEach((v)=>this.stopVoice(v)); }
  async suspendForHiddenPage(){
    this.musicWasPlaying=Boolean(this.schedulerTimer)||this.musicWasPlaying;
    this.stopScheduler(); this.stopLongVoices();
    if(!this.context||this.context.state!=="running")return;
    try{ await this.context.suspend(); this.resumeOnInteraction=true; this.setStatus("الصوت متوقف مؤقتاً"); }catch(_){}
  }
  tone({frequency=440,endFrequency=null,duration=0.14,type="sine",volume=0.16,delay=0,long=false,filterFrequency=5200}={}) {
    if(!this.enabled||!this.sfxEnabled||!this.context||this.context.state!=="running"||!this.sfxBus)return;
    if(long)this.stopLongVoices();
    if(this.activeVoices.size>=18)this.stopVoice(this.activeVoices.values().next().value);
    try{
      const start=this.context.currentTime+Math.max(0,delay);
      const oscillator=this.context.createOscillator(),gain=this.context.createGain(),filter=this.context.createBiquadFilter();
      oscillator.type=type; oscillator.frequency.setValueAtTime(Math.max(30,frequency),start);
      if(endFrequency)oscillator.frequency.exponentialRampToValueAtTime(Math.max(30,endFrequency),start+duration);
      filter.type="lowpass"; filter.Q.value=0.7;
      filter.frequency.setValueAtTime(filterFrequency*0.62,start);
      filter.frequency.exponentialRampToValueAtTime(filterFrequency,start+Math.min(0.09,duration*0.45));
      filter.frequency.exponentialRampToValueAtTime(filterFrequency*0.55,start+duration);
      gain.gain.setValueAtTime(0.0001,start); gain.gain.exponentialRampToValueAtTime(Math.max(0.0002,volume),start+0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
      oscillator.connect(filter); filter.connect(gain); gain.connect(this.sfxBus);
      const harmonic=this.context.createOscillator(), harmonicGain=this.context.createGain();
      harmonic.type="sine"; harmonic.frequency.setValueAtTime(Math.max(60,frequency*2),start);
      if(endFrequency)harmonic.frequency.exponentialRampToValueAtTime(Math.max(60,endFrequency*2),start+duration);
      harmonicGain.gain.value=0.16; harmonic.connect(harmonicGain); harmonicGain.connect(filter);
      harmonic.start(start); harmonic.stop(start+duration+0.03);
      const voice={oscillator,gain,long}; this.activeVoices.add(voice); if(long)this.longVoices.add(voice);
      oscillator.addEventListener("ended",()=>{this.activeVoices.delete(voice);this.longVoices.delete(voice);
        try{oscillator.disconnect();filter.disconnect();gain.disconnect();}catch(_){}},{once:true});
      oscillator.start(start); oscillator.stop(start+duration+0.03);
    }catch(_){}
  }
  noiseSfx({duration=0.25,volume=0.12,delay=0,frequency=1200,type="bandpass",long=false}={}) {
    if(!this.enabled||!this.sfxEnabled||!this.context||this.context.state!=="running")return;
    if(long)this.stopLongVoices();
    try{
      const start=this.context.currentTime+delay,src=this.context.createBufferSource(),filter=this.context.createBiquadFilter(),gain=this.context.createGain();
      src.buffer=this.noiseBuffer; filter.type=type; filter.frequency.setValueAtTime(frequency,start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80,frequency*0.42),start+duration); filter.Q.value=0.8;
      gain.gain.setValueAtTime(0.0001,start); gain.gain.exponentialRampToValueAtTime(volume,start+0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001,start+duration);
      src.connect(filter);filter.connect(gain);gain.connect(this.sfxBus);src.start(start,Math.random());src.stop(start+duration+0.02);
    }catch(_){}
  }
  async play(kind, game=this.currentGame) {
    if(!this.enabled||!this.sfxEnabled||this.isGameSfxMuted(game))return;
    const ready=await this.ensure(); if(!ready||this.isGameSfxMuted(game))return;
    const palettes={
      olympus:{wave:"sawtooth",base:392,filter:2600}, fruitParty:{wave:"sine",base:659,filter:5200},
      luckyFruit:{wave:"square",base:440,filter:2100}, classic777:{wave:"triangle",base:523,filter:4200}
    };
    const p=palettes[game]||palettes.olympus;
    const seq=(notes,type=p.wave,vol=0.13,step=0.09,dur=0.24)=>notes.forEach((f,i)=>this.tone({frequency:f,duration:dur,type,volume:vol,delay:i*step,filterFrequency:p.filter,long:i===0}));
    if(kind==="click")return this.tone({frequency:620,duration:0.07,type:"triangle",volume:0.09});
    if(kind==="chip")return seq([920,1320],"triangle",0.08,0.045,0.09);
    if(kind==="tick"||kind==="lightTick"||kind==="wheelTick"){
      const f=game==="olympus"?520:game==="fruitParty"?980:game==="luckyFruit"?740:860;
      return this.tone({frequency:f,duration:0.035,type:game==="luckyFruit"?"square":"triangle",volume:0.045,filterFrequency:p.filter});
    }
    if(kind==="countdown")return seq(game==="fruitParty"?[784,988,1175]:[523,659,784],p.wave,0.1,0.11,0.14);
    if(kind==="spin"){
      if(game==="olympus"){this.noiseSfx({duration:0.7,volume:0.08,frequency:700,long:true});seq([196,262,392,523],"sawtooth",0.07,0.12,0.42);}
      else if(game==="fruitParty")seq([523,659,784,1047,1319],"sine",0.09,0.07,0.2);
      else if(game==="luckyFruit"){this.noiseSfx({duration:0.55,volume:0.055,frequency:1600,long:true});seq([440,466,523,622],"square",0.055,0.1,0.24);}
      else {this.noiseSfx({duration:0.8,volume:0.045,frequency:2600,type:"highpass",long:true});seq([392,523,659],"triangle",0.08,0.13,0.3);}
      return;
    }
    if(kind==="reelStop"){
      this.tone({frequency:game==="classic777"?150:190,endFrequency:75,duration:0.14,type:"triangle",volume:0.17});
      this.noiseSfx({duration:0.09,volume:0.07,frequency:900}); return;
    }
    if(kind==="explosion"){this.noiseSfx({duration:0.5,volume:0.18,frequency:520,type:"lowpass",long:true});
      this.tone({frequency:120,endFrequency:42,duration:0.45,type:"sine",volume:0.2});return;}
    if(kind==="thunder"){this.noiseSfx({duration:0.75,volume:0.16,frequency:420,type:"lowpass",long:true});
      seq([98,147,196],"sawtooth",0.1,0.05,0.55);return;}
    if(kind==="coin"||kind==="coinRain"){
      const n=kind==="coinRain"?14:5;
      for(let i=0;i<n;i+=1)this.tone({frequency:1180+((i*173)%760),duration:0.12,type:"triangle",volume:0.055,delay:i*0.045,filterFrequency:6500});
      return;
    }
    if(kind==="lose"){
      if(game==="olympus")seq([330,262,196],"sawtooth",0.08,0.16,0.3);
      else if(game==="fruitParty")seq([659,587,523],"sine",0.08,0.13,0.22);
      else if(game==="luckyFruit")seq([440,415,349],"square",0.055,0.15,0.24);
      else seq([392,330,262],"triangle",0.09,0.15,0.28);
      return;
    }
    if(kind==="gift"){seq([880,1109,1319,1760,1568,2093],"sine",0.12,0.11,0.34);this.play("coinRain",game);return;}
    if(kind==="jackpot"){seq([523,659,784,1047,784,1047,1319,1568,2093],"triangle",0.14,0.1,0.36);this.play("coinRain",game);return;}
    if(kind==="bigWin"){
      if(game==="olympus"){seq([392,523,659,784,1047,1319],"sawtooth",0.11,0.12,0.42);this.play("thunder",game);}
      else if(game==="fruitParty")seq([659,784,988,1175,1319,1568,1760],"sine",0.12,0.075,0.26);
      else if(game==="luckyFruit")seq([440,523,622,740,880,1047],"square",0.08,0.1,0.3);
      else seq([523,659,784,1047,1319,1568],"triangle",0.13,0.1,0.34);
      this.play("coinRain",game);return;
    }
    // win
    if(game==="olympus")seq([523,659,784,1047],"sawtooth",0.1,0.1,0.34);
    else if(game==="fruitParty")seq([784,988,1175,1568],"sine",0.11,0.07,0.22);
    else if(game==="luckyFruit")seq([523,622,740,880],"square",0.07,0.09,0.24);
    else seq([659,784,1047,1319],"triangle",0.12,0.09,0.28);
  }
  celebrate(game=this.currentGame,big=false){
    this.setIntensity(big?0.98:0.78,big?4200:2600);
    this.play(big?"bigWin":"win",game);
  }
}

const $ = (selector) => document.querySelector(selector);
const elements = {
  balance: $("#balanceValue"), dailyCoins: $("#dailyCoinsButton"),
  soundToggle: $("#soundToggleButton"), soundIcon: $("#soundToggleIcon"), soundText: $("#soundToggleText"),
  volume: $("#gameVolume"), musicVolume: $("#musicVolume"), musicToggle: $("#musicToggleButton"),
  musicToggleText: $("#musicToggleText"), sfxToggle: $("#sfxToggleButton"), sfxToggleText: $("#sfxToggleText"),
  audioStatus: $("#audioStatus"),
  seats: $("#seatsGrid"), enterRoom: $("#enterRoomButton"), enableMic: $("#enableMicButton"), micPanel: $("#micPanel"), giftButton: $("#giftButton"), giftOverlay: $("#giftOverlay"),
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
  roomInviteBadge: $("#roomInviteBadge"), listenersCount: $("#listenersCount"),
  activeRoomGameLabel: $("#activeRoomGameLabel"), roomSettingsToggle: $("#roomSettingsToggle"),
  roomSettingsForm: $("#roomSettingsForm"), roomSettingsHint: $("#roomSettingsHint"),
  settingsRoomName: $("#settingsRoomName"), settingsRoomTopic: $("#settingsRoomTopic"),
  settingsRoomPrivacy: $("#settingsRoomPrivacy"), settingsRoomPassword: $("#settingsRoomPassword"),
  copyInviteButton: $("#copyInviteButton"), regenerateInviteButton: $("#regenerateInviteButton"),
  deleteRoomButton: $("#deleteRoomButton"), roomViewTabs: $("#roomViewTabs"),
  roomMainView: $("#roomMainView"), roomGames: $("#games"),
  roomsSection: $("#rooms"), roomSectionEl: $("#room"), exitRoom: $("#exitRoomButton"),
  gameBack: $("#gameBackButton"), gamesHead: $(".games-head"), gameCards: $(".game-cards"),
  brand: $(".brand"), shareRoom: $("#shareRoomButton"), roomIdLabel: $("#roomIdLabel"),
  toolbarGames: $("#toolbarGamesButton"), toolbarMenu: $("#toolbarMenuButton"),
  emojiToggle: $("#emojiToggleButton"), emojiRow: $("#emojiRow"), toolbarChat: $("#toolbarChatButton"),
  roomOwnerProfile: $("#roomOwnerProfileButton"), roomOwnerName: $("#roomOwnerName"),
  roomFollow: $("#roomFollowButton"), roomPrivate: $("#roomPrivateButton"), roomMusic: $("#roomMusicButton"),
  sideGames: $("#sideGamesButton"), sidePrivate: $("#sidePrivateButton"), sideGift: $("#sideGiftButton"),
  seatMenu: $("#seatMenu"), seatMenuTitle: $("#seatMenuTitle"), seatMove: $("#seatMoveButton"),
  seatLock: $("#seatLockButton"), seatMenuCancel: $("#seatMenuCancel"),
  profileOverlay: $("#profileOverlay"), profileClose: $("#profileCloseButton"), profileAvatar: $("#profileAvatar"),
  profileName: $("#profileName"), profileMeta: $("#profileMeta"), profileFollow: $("#profileFollowButton"),
  profilePrivate: $("#profilePrivateButton"), privateOverlay: $("#privateOverlay"), privateClose: $("#privateCloseButton"),
  privateTitle: $("#privateTitle"), privateMeta: $("#privateMeta"), privateMessages: $("#privateMessages"),
  privateForm: $("#privateForm"), privateInput: $("#privateInput"),
  musicOverlay: $("#musicOverlay"), musicClose: $("#musicCloseButton"), musicFileInput: $("#musicFileInput"),
  musicStatus: $("#musicStatus"), musicNowTitle: $("#musicNowTitle"), musicTime: $("#musicTime"),
  musicProgress: $("#musicProgress"), musicPrev: $("#musicPrevButton"), musicPlay: $("#musicPlayButton"),
  musicNext: $("#musicNextButton"), musicPlayerVolume: $("#musicPlayerVolume"),
  musicPlaylist: $("#musicPlaylist"), roomMusicAudio: $("#roomMusicAudio")
};


/* ---------- رموز أصلية غنية مولّدة لـ Dream ---------- */
let svgUid = 0;
function symbolArt(kind, extraClass = "") {
  const src = window.DREAM_SYMBOLS && window.DREAM_SYMBOLS[kind];
  if (!src) return "";
  return `<img class="symbol-art ${extraClass}" src="${src}" width="160" height="160" alt="" aria-hidden="true" draggable="false" decoding="async" fetchpriority="low">`;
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
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const motionWait = (ms) => wait(prefersReducedMotion ? Math.min(ms, 90) : ms);

/* ---------- محرك مؤثرات فوز خفيف: Canvas واحد لكل لوحة، بلا مئات عناصر DOM ---------- */
const DREAM_FX_MAX_PARTICLES = 18;
// Adaptive Olympus quality: 0=full, 1=balanced, 2=light. Downgrades only, to avoid oscillation.
const olympusPhoneLight = window.matchMedia("(max-width: 760px)").matches || (navigator.hardwareConcurrency || 8) <= 4;
const olympusPerf = { level: olympusPhoneLight ? 2 : 0, emaMs: 16.7, frames: 0, slowFrames: 0 };
function noteOlympusFrame(dtMs) {
  if (!(dtMs > 0) || dtMs > 250) return;
  olympusPerf.emaMs = olympusPerf.emaMs * 0.92 + dtMs * 0.08;
  olympusPerf.frames += 1;
  if (dtMs > 27) olympusPerf.slowFrames += 1; else olympusPerf.slowFrames = Math.max(0, olympusPerf.slowFrames - 1);
  if (olympusPerf.level < 2 && olympusPerf.frames > 24 && (olympusPerf.emaMs > 23 || olympusPerf.slowFrames >= 7)) {
    olympusPerf.level += 1; olympusPerf.frames = 0; olympusPerf.slowFrames = 0; olympusPerf.emaMs = 18;
    document.querySelector("#panel-olympus")?.setAttribute("data-perf-level", String(olympusPerf.level));
    const fx = fxByPanel.get(document.querySelector("#panel-olympus")); if (fx) fx.needsResize = true; // Never zero fx.width: clearRect(0,...) would leave coin trails.
  }
}
const fxByPanel = new WeakMap();
const coinSprite = new Image();
let coinSpriteReady = false;
let coinSpriteSmall = null;
if (window.DREAM_SYMBOLS?.coin) {
  coinSprite.src = window.DREAM_SYMBOLS.coin;
  const ready = () => {
    try { const c=document.createElement("canvas"); c.width=c.height=96; c.getContext("2d").drawImage(coinSprite,0,0,96,96); coinSpriteSmall=c; } catch(_){}
    coinSpriteReady = true;
  };
  coinSprite.decode?.().then(ready).catch(ready);
}
// فكّ ترميز الرموز مرة واحدة في وقت الخمول حتى لا يحدث أثناء الفوز.
(function predecodeSymbols() {
  const sources = Object.values(window.DREAM_SYMBOLS || {});
  let index = 0;
  const step = () => {
    const end = Math.min(sources.length, index + 4);
    for (; index < end; index += 1) { const img = new Image(); img.src = sources[index]; img.decode?.().catch(() => {}); }
    if (index < sources.length) schedule();
  };
  const schedule = () => ("requestIdleCallback" in window ? window.requestIdleCallback(step, { timeout: 1800 }) : window.setTimeout(step, 240));
  if (sources.length) schedule();
})();
const glowSprite = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d"); const g = x.createRadialGradient(32,32,2,32,32,30);
  g.addColorStop(0,"rgba(255,255,240,1)"); g.addColorStop(.32,"rgba(255,226,138,.95)");
  g.addColorStop(.68,"rgba(246,196,83,.34)"); g.addColorStop(1,"rgba(246,196,83,0)");
  x.fillStyle = g; x.fillRect(0,0,64,64); return c;
})();

function fxState(panel) {
  let fx = fxByPanel.get(panel);
  if (fx) return fx;
  const canvas = document.createElement("canvas");
  canvas.className = "win-fx-canvas"; canvas.setAttribute("aria-hidden", "true");
  panel.append(canvas);
  fx = { canvas, ctx: canvas.getContext("2d", { alpha: true }), particles: [], pool: [], raf: 0,
    last: 0, timers: new Set(), flashTimer: 0, banner: null, bannerRaf: 0, bannerTimer: 0, width: 0, height: 0, dpr: 1, needsResize: true, running: false, generation: 0 };
  fxByPanel.set(panel, fx);
  return fx;
}
function fxResize(panel, fx) {
  const width = Math.max(1, panel.clientWidth), height = Math.max(1, panel.clientHeight);
  const dpr = panel.id === "panel-olympus" ? (olympusPerf.level >= 2 ? 0.75 : 1) : Math.min(window.devicePixelRatio || 1, 1);
  const backingWidth = Math.max(1, Math.round(width*dpr)), backingHeight = Math.max(1, Math.round(height*dpr));
  if (fx.needsResize || fx.width !== width || fx.height !== height || fx.dpr !== dpr ||
      fx.canvas.width !== backingWidth || fx.canvas.height !== backingHeight) {
    fx.width = width; fx.height = height; fx.dpr = dpr; fx.needsResize = false;
    if (fx.canvas.width !== backingWidth) fx.canvas.width = backingWidth;
    if (fx.canvas.height !== backingHeight) fx.canvas.height = backingHeight;
    fx.ctx.setTransform(dpr,0,0,dpr,0,0);
  }
}
function fxClear(fx) {
  // Clear the entire backing store in identity space every frame. Clearing only
  // fx.width/fx.height is unsafe if layout/DPR changed or width was invalidated.
  fx.ctx.setTransform(1,0,0,1,0,0);
  fx.ctx.globalAlpha = 1;
  fx.ctx.globalCompositeOperation = "source-over";
  fx.ctx.clearRect(0,0,fx.canvas.width,fx.canvas.height);
  fx.ctx.setTransform(fx.dpr || 1,0,0,fx.dpr || 1,0,0);
}
function fxStop(fx) {
  fx.generation += 1;
  fx.running = false;
  if (fx.raf) cancelAnimationFrame(fx.raf);
  fx.raf = 0;
  fx.particles.length = 0;
  fxClear(fx);
}
function fxParticle(fx) { return fx.pool.pop() || {}; }
function fxSpawn(panel, kind, requested) {
  if (!panel || prefersReducedMotion) return;
  const fx = fxState(panel); fxResize(panel, fx);
  const isOlympus = panel.id === "panel-olympus";
  const kindCap = isOlympus ? (kind === "coin" ? [4,3,2][olympusPerf.level] : [10,7,5][olympusPerf.level]) : (kind === "coin" ? 6 : 12);
  // A new batch replaces the previous batch of the same kind; batches never stack.
  fx.particles = fx.particles.filter((p) => p.kind !== kind);
  const room = Math.max(0, DREAM_FX_MAX_PARTICLES - fx.particles.length);
  const count = Math.min(requested, room, kindCap);
  const colors = ["#ffe28a","#f6c453","#b79cff","#67e8f9","#ff8ac2","#6ee7c8"];
  for (let i=0;i<count;i+=1) {
    const p = fxParticle(fx); p.kind = kind; p.age = 0; p.delay = kind === "coin" ? Math.random()*0.18 : Math.random()*0.05;
    if (kind === "coin") {
      p.x = fx.width*(0.06+Math.random()*0.88); p.y = -34-Math.random()*70;
      p.vx = (Math.random()-.5)*42; p.vy = 270+Math.random()*110; p.gravity = 520;
      p.size = 18+Math.random()*9; p.life = 1.05+Math.random()*0.25;
    } else {
      const angle = Math.random()*Math.PI*2, speed = 105+Math.random()*285;
      p.x = fx.width/2; p.y = fx.height*0.56; p.vx = Math.cos(angle)*speed;
      p.vy = Math.sin(angle)*speed*0.72-125; p.gravity = 330;
      p.size = 10+Math.random()*14; p.life = 0.7+Math.random()*0.3;
    }
    p.rotation = Math.random()*Math.PI*2; p.spin = (Math.random()-.5)*11;
    p.color = colors[i % colors.length]; fx.particles.push(p);
  }
  if (count && !fx.running) {
    fx.running = true; fx.last = performance.now();
    const generation = fx.generation;
    fx.raf = requestAnimationFrame((now)=>fxFrame(panel,fx,now,generation));
  }
}
function fxFrame(panel, fx, now, generation) {
  if (generation !== fx.generation) return; // stale rAF chain: never draw again
  fx.raf = 0;
  const rawDtMs = now-fx.last; if (panel.id === "panel-olympus") noteOlympusFrame(rawDtMs);
  const dt = Math.min(0.05, Math.max(0.001, rawDtMs/1000)); fx.last = now;
  fxResize(panel, fx);
  const { ctx } = fx; fxClear(fx);
  for (let i=fx.particles.length-1;i>=0;i-=1) {
    const p = fx.particles[i];
    if (p.delay > 0) { p.delay -= dt; continue; }
    p.age += dt;
    if (p.age >= p.life || p.y > fx.height+40) { fx.particles.splice(i,1); if (fx.pool.length<72) fx.pool.push(p); continue; }
    p.vy += p.gravity*dt; p.vx *= (1-0.55*dt); p.x += p.vx*dt; p.y += p.vy*dt; p.rotation += p.spin*dt;
    const fadeIn = Math.min(1,p.age/0.08), fadeOut = Math.min(1,(p.life-p.age)/0.34);
    ctx.globalAlpha = Math.max(0,Math.min(fadeIn,fadeOut));
    if (p.kind === "coin" && coinSpriteReady) {
      ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(p.rotation*0.32);
      ctx.scale(Math.max(0.24,Math.abs(Math.cos(p.rotation))),1);
      ctx.drawImage(coinSpriteSmall || coinSprite,-p.size/2,-p.size/2,p.size,p.size); ctx.restore();
    } else if (p.kind === "coin") {
      ctx.fillStyle = "#f6c453"; ctx.beginPath(); ctx.arc(p.x,p.y,p.size*0.36,0,Math.PI*2); ctx.fill();
    } else {
      ctx.drawImage(glowSprite,p.x-p.size/2,p.y-p.size/2,p.size,p.size);
    }
  }
  ctx.globalAlpha = 1;
  if (fx.particles.length && document.visibilityState === "visible") {
    fx.raf = requestAnimationFrame((next)=>fxFrame(panel,fx,next,generation));
  } else {
    fx.running = false; fx.raf = 0; fx.particles.length = 0; fxClear(fx);
  }
}
function burstParticles(panel, count = 16) { fxSpawn(panel, "spark", Math.min(count, 16)); }
function coinRain(panel, count = 8) { fxSpawn(panel, "coin", Math.min(count, 8)); }
function panelFlash(panel, kind="win") {
  if (!panel) return;
  const fx = fxState(panel); window.clearTimeout(fx.flashTimer);
  panel.classList.remove("flash-win","flash-thunder","shake");
  requestAnimationFrame(() => panel.classList.add(kind==="thunder" ? "flash-thunder" : "flash-win"));
  fx.flashTimer = window.setTimeout(()=>panel.classList.remove("flash-win","flash-thunder","shake"), 680);
}
function showWinBanner(panel, amount, label="فوز") {
  if (!panel || !(amount>0)) return;
  const fx = fxState(panel);
  cancelAnimationFrame(fx.bannerRaf); window.clearTimeout(fx.bannerTimer);
  if (!fx.banner) {
    fx.banner = document.createElement("div"); fx.banner.className = "win-banner";
    fx.banner.innerHTML = "<small></small><strong>0</strong><span>عملة</span>"; panel.append(fx.banner);
  }
  const banner = fx.banner, value = banner.querySelector("strong");
  banner.querySelector("small").textContent = label; banner.hidden = false;
  banner.classList.remove("is-visible"); requestAnimationFrame(()=>banner.classList.add("is-visible"));
  const started = performance.now(), duration = prefersReducedMotion ? 1 : 900; let lastTextAt = 0, lastText = "";
  const tick = (now) => {
    const t = Math.min(1,(now-started)/duration), eased = 1-Math.pow(1-t,3);
    if (t === 1 || now-lastTextAt >= 42) {
      const text = formatCoins(amount*eased);
      if (text !== lastText) { value.textContent = text; lastText = text; }
      lastTextAt = now;
    }
    if (t < 1) fx.bannerRaf = requestAnimationFrame(tick);
  };
  fx.bannerRaf = requestAnimationFrame(tick);
  fx.bannerTimer = window.setTimeout(()=>{ banner.classList.remove("is-visible"); banner.hidden = true; }, 2350);
}
function celebratePanel(panel, game, amount, big=false, label="فوز") {
  if (!panel) return;
  const fx = fxState(panel);
  fx.timers.forEach((timer)=>window.clearTimeout(timer)); fx.timers.clear();
  fxStop(fx);
  panelFlash(panel, game==="olympus"&&big ? "thunder" : "win");
  showWinBanner(panel, amount, label);
  audio.celebrate(game, big);
  // مراحل قصيرة: لا تنطلق الجسيمات والعملات والبانر والفلاش كلها في الإطار نفسه.
  requestAnimationFrame(()=>burstParticles(panel, big ? 16 : 12));
  const coinTimer = window.setTimeout(()=>coinRain(panel, big ? 8 : 6), 170);
  fx.timers.add(coinTimer);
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

let saveStateTimer = 0, historyRenderTimer = 0;
function saveStateNow() {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
}
function saveState() {
  window.clearTimeout(saveStateTimer);
  saveStateTimer = window.setTimeout(saveStateNow, 320);
}
function scheduleHistoryRender() {
  window.clearTimeout(historyRenderTimer);
  historyRenderTimer = window.setTimeout(renderHistory, 720);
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
  scheduleHistoryRender();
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

const betChips = [...document.querySelectorAll(".bet-chip")];
function setTextIfChanged(element, text) { if (element && element.textContent !== text) element.textContent = text; }
function renderWallet() {
  setTextIfChanged(elements.balance, formatCoins(state.balance));
  setTextIfChanged(elements.jackpot, formatCoins(state.jackpot));
  setTextIfChanged(elements.olympusFree, String(state.olympusFreeSpins));
  setTextIfChanged(elements.olympusMultiplier, `×${state.olympusTotalMultiplier}`);
  betChips.forEach((chip) => chip.classList.toggle("active", Number(chip.dataset.bet) === state.bet));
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
let roomSection = "all"; // mine | all | new — horizontal tabs, one section visible at a time
let roomView = "room"; // room | games — games live in their own slot inside the room
let enteredRoomId = null; // null on app entry: no seats/mics/games shown until the user enters a room
let micToolsRevealed = false;
let screen = "home"; // home | room | games | game — one clean screen at a time, nothing stacked below
let openGame = null; // set only on the game screen

/* room-sections:start — pure logic, unit-tested in npm test */
const CURRENT_USER_ID = "me";
const DEMO_ROOM_IDS = new Set(["stars","friends","games","music","vip","algeria"]);
const NEW_ROOM_WINDOW_MS = 48 * 60 * 60 * 1000;
function sanitizeIdList(value) {
  return [...new Set((Array.isArray(value) ? value : []).filter((id) => typeof id === "string" && id))];
}
function roomCreatedAtMs(room) {
  const raw = room ? room.createdAt : null;
  const ms = typeof raw === "number" ? raw : (typeof raw === "string" && raw ? Date.parse(raw) : NaN);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}
function isRoomOwner(room) { return Boolean(room) && room.ownerId === CURRENT_USER_ID; }
function isRoomSupervisor(room) {
  return Boolean(room) && (sanitizeIdList(room.supervisorIds).includes(CURRENT_USER_ID)
    || sanitizeIdList(room.adminIds).includes(CURRENT_USER_ID));
}
function isNewRoom(room, now = Date.now()) {
  const created = roomCreatedAtMs(room);
  if (created === null) return false; // no trustworthy date: never counted as new
  const age = now - created;
  return age >= -60000 && age <= NEW_ROOM_WINDOW_MS;
}
function roomActivityMs(room) {
  if (!room || typeof room !== "object") return null;
  const stamps = [room.lastActivityAt, room.updatedAt]
    .map((value) => typeof value === "number" ? value : (typeof value === "string" && value ? Date.parse(value) : NaN))
    .filter((value) => Number.isFinite(value) && value > 0);
  (Array.isArray(room.chat) ? room.chat : []).forEach((entry) => {
    const at = entry && typeof entry.at === "string" ? Date.parse(entry.at) : NaN;
    if (Number.isFinite(at) && at > 0) stamps.push(at);
  });
  return stamps.length ? Math.max(...stamps) : null;
}
function isDedupableRoomOwner(ownerId) {
  // Demo/platform rooms and legacy rooms without a trustworthy owner identity
  // are not a user's personal room, so they must not collapse into one another.
  return typeof ownerId === "string" && ownerId && ownerId !== "dream-demo" && ownerId !== "unknown";
}
function mergeDuplicateRoom(keeper, duplicate) {
  const merged = { ...keeper };
  const supervisorIds = sanitizeIdList([
    ...sanitizeIdList(keeper.supervisorIds), ...sanitizeIdList(keeper.adminIds),
    ...sanitizeIdList(duplicate.supervisorIds), ...sanitizeIdList(duplicate.adminIds)
  ]).filter((id) => id !== merged.ownerId);
  merged.supervisorIds = supervisorIds;
  merged.adminIds = [...supervisorIds];
  merged.currentSeat = sanitizeCurrentSeat(keeper.currentSeat ?? duplicate.currentSeat, []);
  merged.lockedSeats = [...new Set([
    ...(Array.isArray(keeper.lockedSeats) ? keeper.lockedSeats : []),
    ...(Array.isArray(duplicate.lockedSeats) ? duplicate.lockedSeats : [])
  ].filter((n) => Number.isInteger(n) && n >= 1 && n <= 10 && n !== merged.currentSeat))].sort((a, b) => a - b);

  const chatByKey = new Map();
  [...(Array.isArray(duplicate.chat) ? duplicate.chat : []), ...(Array.isArray(keeper.chat) ? keeper.chat : [])]
    .forEach((entry) => {
      if (!entry || typeof entry !== "object") return;
      const key = `${entry.at || ""}\u0000${entry.name || ""}\u0000${entry.text || ""}`;
      chatByKey.set(key, entry);
    });
  merged.chat = cleanRoomChat([...chatByKey.values()]
    .sort((a, b) => (Date.parse(a.at || "") || 0) - (Date.parse(b.at || "") || 0)));

  const created = [roomCreatedAtMs(keeper), roomCreatedAtMs(duplicate)].filter((value) => value !== null);
  if (created.length) merged.createdAt = new Date(Math.min(...created)).toISOString();
  const activity = [roomActivityMs(keeper), roomActivityMs(duplicate)].filter((value) => value !== null);
  if (activity.length) {
    merged.lastActivityAt = new Date(Math.max(...activity)).toISOString();
    merged.updatedAt = merged.lastActivityAt;
  }

  // Keep the surviving room's identity/settings; only fill gaps from a duplicate.
  if (!merged.name && duplicate.name) merged.name = duplicate.name;
  if (!merged.topic && duplicate.topic) merged.topic = duplicate.topic;
  if (!merged.inviteCode && duplicate.inviteCode) merged.inviteCode = duplicate.inviteCode;
  if (!Array.isArray(merged.colors) && Array.isArray(duplicate.colors)) merged.colors = duplicate.colors;
  if ((!merged.password && duplicate.password) || (!merged.privacy && duplicate.privacy)) {
    merged.privacy = duplicate.privacy || merged.privacy;
    merged.password = duplicate.password || merged.password || "";
  }
  const inviteCodes = [...new Set([
    merged.inviteCode, duplicate.inviteCode,
    ...(Array.isArray(keeper.alternateInviteCodes) ? keeper.alternateInviteCodes : []),
    ...(Array.isArray(duplicate.alternateInviteCodes) ? duplicate.alternateInviteCodes : [])
  ].filter((code) => typeof code === "string" && code))];
  merged.alternateInviteCodes = inviteCodes.filter((code) => code !== merged.inviteCode);
  const passwords = [...new Set([
    merged.password, duplicate.password,
    ...(Array.isArray(keeper.alternatePasswords) ? keeper.alternatePasswords : []),
    ...(Array.isArray(duplicate.alternatePasswords) ? duplicate.alternatePasswords : [])
  ].filter((password) => typeof password === "string" && password))];
  merged.alternatePasswords = passwords.filter((password) => password !== merged.password);
  return merged;
}
function dedupeRoomsByOwner(rooms, preferredRoomId = null) {
  const list = Array.isArray(rooms) ? rooms.filter((room) => room && typeof room === "object") : [];
  const groups = new Map();
  list.forEach((room, index) => {
    if (!isDedupableRoomOwner(room.ownerId)) return;
    if (!groups.has(room.ownerId)) groups.set(room.ownerId, []);
    groups.get(room.ownerId).push({ room, index });
  });

  const replacements = new Map(); // first index in group -> merged keeper
  const removedIndexes = new Set();
  const keeperIdByRemovedId = new Map();
  groups.forEach((entries) => {
    if (entries.length < 2) return;
    const preferred = entries.find(({ room }) => room.id === preferredRoomId);
    const keeperEntry = preferred || [...entries].sort((a, b) => {
      const activityA = roomActivityMs(a.room);
      const activityB = roomActivityMs(b.room);
      if (activityA !== null || activityB !== null) {
        return (activityB || 0) - (activityA || 0) || a.index - b.index;
      }
      const createdA = roomCreatedAtMs(a.room);
      const createdB = roomCreatedAtMs(b.room);
      if (createdA !== null || createdB !== null) {
        return (createdA ?? Number.MAX_SAFE_INTEGER) - (createdB ?? Number.MAX_SAFE_INTEGER) || a.index - b.index;
      }
      return a.index - b.index;
    })[0];
    let keeper = { ...keeperEntry.room };
    entries.forEach(({ room, index }) => {
      if (index !== keeperEntry.index) keeper = mergeDuplicateRoom(keeper, room);
      if (room.id !== keeper.id) keeperIdByRemovedId.set(room.id, keeper.id);
    });
    const firstIndex = entries[0].index;
    replacements.set(firstIndex, keeper);
    entries.forEach(({ index }) => { if (index !== firstIndex) removedIndexes.add(index); });
  });

  const deduped = [];
  list.forEach((room, index) => {
    if (replacements.has(index)) deduped.push(replacements.get(index));
    else if (!removedIndexes.has(index)) deduped.push(room);
  });
  return { rooms: deduped, keeperIdByRemovedId };
}
function ownedRoom(rooms) {
  return dedupeRoomsByOwner(rooms).rooms.find((room) => isRoomOwner(room)) || null;
}
function canCreateRoom(rooms) { return !ownedRoom(rooms); }
function roomSectionRooms(section, rooms, now = Date.now()) {
  const list = dedupeRoomsByOwner(rooms).rooms;
  if (section === "mine") {
    return list.filter((room) => isRoomOwner(room) || isRoomSupervisor(room))
      .sort((a, b) => Number(isRoomOwner(b)) - Number(isRoomOwner(a))
        || (roomCreatedAtMs(b) || 0) - (roomCreatedAtMs(a) || 0));
  }
  if (section === "new") {
    return list.filter((room) => isNewRoom(room, now))
      .sort((a, b) => roomCreatedAtMs(b) - roomCreatedAtMs(a));
  }
  return [...list];
}
function roomAgeLabel(room, now = Date.now()) {
  const created = roomCreatedAtMs(room);
  if (created === null) return "تاريخ الفتح غير مؤكد";
  const minutes = Math.max(0, Math.floor((now - created) / 60000));
  if (minutes < 1) return "فُتحت الآن";
  if (minutes < 60) return `فُتحت قبل ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `فُتحت قبل ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  return `فُتحت قبل ${days} يوم`;
}
function isWinChatMessage(entry) {
  const text = String(entry && entry.text || "").trim();
  return Boolean(entry && entry.system) && (
    /فاز\s+ب/.test(text) || /^فزت\s+ب/.test(text) || /عملة في أوليمبوس/.test(text) ||
    /حفلة الفواكه وقفت على/.test(text) || /انفتح جاكبوت 777/.test(text) ||
    /فازت!.*عملة/.test(text) || /ربحت\s+.*عملة/.test(text)
  );
}
function cleanRoomChat(chat) {
  return (Array.isArray(chat) ? chat : [])
    .filter((entry) => entry && typeof entry === "object" && !isWinChatMessage(entry)
      && !/^تم إنشاء غرفة\b/.test(String(entry.text || "").trim()))
    .slice(-60);
}
function sanitizeCurrentSeat(value, lockedSeats = []) {
  const seat = Number.isInteger(value) && value >= 1 && value <= 10 ? value : 3;
  return lockedSeats.includes(seat) ? 3 : seat;
}
function moveToSeat(room, seatNumber) {
  if (!room || !Number.isInteger(seatNumber) || seatNumber < 1 || seatNumber > 10) return false;
  const locked = Array.isArray(room.lockedSeats) ? room.lockedSeats : [];
  if (locked.includes(seatNumber)) return false;
  room.currentSeat = seatNumber;
  return true;
}
function toggleFollowId(following, userId) {
  const list = sanitizeIdList(following);
  if (!userId || userId === CURRENT_USER_ID) return list;
  return list.includes(userId) ? list.filter((id) => id !== userId) : [...list, userId];
}
function normalizeRoom(room) {
  const source = room && typeof room === "object" ? room : {};
  const supervisorIds = sanitizeIdList([...sanitizeIdList(source.supervisorIds), ...sanitizeIdList(source.adminIds)]);
  let ownerId = typeof source.ownerId === "string" && source.ownerId ? source.ownerId : null;
  if (!ownerId) {
    if (DEMO_ROOM_IDS.has(source.id)) ownerId = "dream-demo";
    else if (source.mine === true || (typeof source.id === "string" && source.id.startsWith("room-"))) ownerId = CURRENT_USER_ID;
    else ownerId = "unknown";
  }
  let createdMs = roomCreatedAtMs(source);
  if (createdMs === null && typeof source.id === "string") {
    const match = source.id.match(/^room-(\d{12,})$/);
    if (match) {
      const derived = Number(match[1]);
      if (derived > Date.UTC(2020, 0, 1) && derived <= Date.now() + 86400000) createdMs = derived;
    }
  }
  let lockedSeats = [...new Set((Array.isArray(source.lockedSeats) ? source.lockedSeats : [])
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 10))];
  const currentSeat = sanitizeCurrentSeat(source.currentSeat, lockedSeats);
  lockedSeats = lockedSeats.filter((n) => n !== currentSeat);
  return {
    ...source, ownerId, supervisorIds, adminIds: [...supervisorIds], lockedSeats, currentSeat,
    chat: cleanRoomChat(source.chat),
    createdAt: createdMs === null ? null : new Date(createdMs).toISOString(),
    owner: ownerId === CURRENT_USER_ID ? "أنت" : (ownerId === "dream-demo" ? "Dream" : "صاحب الغرفة"),
    mine: ownerId === CURRENT_USER_ID, listeners: 1
  };
}
/* room-sections:end */

function makeInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "DRM-";
  for (let i = 0; i < 6; i += 1) code += alphabet[randomInt(alphabet.length)];
  return code;
}
function roomChat(name, text, system = false) { return { name, text, system, at: new Date().toISOString() }; }
function defaultRooms() {
  const demo = (id,name,topic,privacy,password,inviteCode,colors) => ({
    id, name, topic: `${topic} — غرفة تجريبية فارغة`, privacy, password, inviteCode,
    owner:"Dream", ownerId:"dream-demo", supervisorIds:[], adminIds:[], lockedSeats:[], currentSeat:3, createdAt:null,
    mine:false, listeners:1, seed:0, colors,
    chat:[roomChat("Dream","هذه غرفة تجريبية فارغة. أنت وحدك هنا حتى ينضم أشخاص حقيقيون.",true)]
  });
  return [
    demo("stars","ليلة النجوم العربية","نقاش هادئ وألعاب جماعية","public","","DRM-STARS",["rgba(76,43,179,.52)","rgba(9,11,24,.92)"]),
    demo("friends","مجلس الأصدقاء","غرفة خاصة للأصدقاء","private","dream","DRM-FRIEND",["rgba(15,95,86,.5)","rgba(7,18,24,.94)"]),
    demo("games","صالة الألعاب الليلية","أوليمبوس، فواكه، و777","public","","DRM-GAMES",["rgba(138,84,16,.48)","rgba(18,10,24,.94)"]),
    demo("music","سهرة موسيقية","غناء وطلبات أغاني","public","","DRM-MUSIC",["rgba(124,43,179,.5)","rgba(10,10,28,.94)"]),
    demo("vip","مجلس VIP","غرفة خاصة هادئة","private","vip","DRM-VIP777",["rgba(92,56,5,.52)","rgba(10,8,18,.96)"]),
    demo("algeria","قهوة الجزائر","لهجة جزائرية وضحك","public","","DRM-DZ",["rgba(21,101,52,.46)","rgba(7,18,20,.94)"])
  ];
}
function loadRooms() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(ROOMS_KEY) || "null");
    if (parsed && Array.isArray(parsed.rooms) && parsed.rooms.length) {
      // Migration: strip invented people/fake chat; add ownerId/supervisorIds/createdAt
      // without inventing supervision or a creation date (unknown date stays null, so
      // legacy rooms are not falsely counted in «الجديد»).
      const normalizedRooms = parsed.rooms.map((room) => normalizeRoom({
        ...room,
        chat:cleanRoomChat((Array.isArray(room.chat)?room.chat:[]).filter((entry)=>entry && (entry.name==="أنت" || entry.name==="Dream")))
      }));
      // One owned room per user: collapse saved duplicates for the same owner,
      // preferring the room that was active/entered, then latest activity.
      const { rooms, keeperIdByRemovedId } = dedupeRoomsByOwner(normalizedRooms, parsed.activeRoomId || null);
      const activeRoomId = keeperIdByRemovedId.get(parsed.activeRoomId) || parsed.activeRoomId;
      return { rooms, activeRoomId: rooms.some((room) => room.id === activeRoomId) ? activeRoomId : rooms[0].id };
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
  return room.privacy === "public" || isRoomOwner(room) || isRoomSupervisor(room)
    || room.ownerId === "dream-demo" || unlockedRooms.has(room.id);
}
function renderRoomSectionTabs() {
  const counts = {
    mine: roomSectionRooms("mine", roomState.rooms).length,
    all: roomSectionRooms("all", roomState.rooms).length,
    new: roomSectionRooms("new", roomState.rooms).length
  };
  document.querySelectorAll("[data-room-section]").forEach((button) => {
    const active = button.dataset.roomSection === roomSection;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll("[data-room-count]").forEach((badge) => {
    badge.textContent = String(counts[badge.dataset.roomCount] ?? 0);
  });
}
function renderCreateRoomButton() {
  const mine = ownedRoom(roomState.rooms);
  if (!elements.createRoomToggle) return mine;
  elements.createRoomToggle.dataset.mode = mine ? "edit-own-room" : "create-room";
  elements.createRoomToggle.setAttribute("aria-label", mine ? "تعديل غرفتي" : "إنشاء غرفة");
  elements.createRoomToggle.innerHTML = mine
    ? `<svg aria-hidden="true"><use href="#icon-settings"/></svg> تعديل غرفتي`
    : `<svg aria-hidden="true"><use href="#icon-plus"/></svg> إنشاء غرفة`;
  if (mine && elements.createRoomForm) elements.createRoomForm.hidden = true;
  return mine;
}
function touchRoom(room) {
  if (!room) return;
  const now = new Date().toISOString();
  room.lastActivityAt = now;
  room.updatedAt = now;
}
function enforceOneRoomPerOwner() {
  const { rooms, keeperIdByRemovedId } = dedupeRoomsByOwner(roomState.rooms, enteredRoomId || roomState.activeRoomId);
  if (rooms.length !== roomState.rooms.length) {
    roomState.rooms = rooms;
    roomState.activeRoomId = keeperIdByRemovedId.get(roomState.activeRoomId) || roomState.activeRoomId;
    if (!roomState.rooms.some((room) => room.id === roomState.activeRoomId)) roomState.activeRoomId = roomState.rooms[0].id;
    saveRooms();
  }
  return roomState.rooms;
}
function renderRooms() {
  enforceOneRoomPerOwner();
  renderCreateRoomButton();
  renderRoomSectionTabs();
  elements.roomsGrid.replaceChildren();
  const visible = roomSectionRooms(roomSection, roomState.rooms);
  if (!visible.length) {
    const empty = document.createElement("div"); empty.className = "rooms-empty";
    empty.textContent = roomSection === "mine"
      ? "ما عندك حتى غرفة بعد، ولا غرفة تشرف عليها. أنشئ غرفتك من الزر أعلاه وستظهر هنا في «الخاصة بي»."
      : roomSection === "new"
        ? "لا توجد غرف جديدة فُتحت خلال آخر 48 ساعة."
        : "لا توجد غرف بعد.";
    elements.roomsGrid.append(empty); return;
  }
  visible.forEach((room) => {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `room-card${room.id === roomState.activeRoomId ? " active" : ""}`;
    card.style.setProperty("--room-a", room.colors?.[0] || "rgba(76,43,179,.5)");
    card.style.setProperty("--room-b", room.colors?.[1] || "rgba(9,11,24,.92)");
    card.setAttribute("aria-label", `دخول غرفة ${room.name}`);
    const relation = isRoomOwner(room) ? "غرفتي" : isRoomSupervisor(room) ? "إشراف"
      : room.ownerId === "dream-demo" ? "غرفة تجريبية" : "غرفة أخرى";
    card.innerHTML = `
      <span class="room-card-top">
        <span class="room-privacy ${room.privacy}"><svg aria-hidden="true"><use href="#icon-${room.privacy === "private" ? "lock" : "globe"}"/></svg>${room.privacy === "private" ? "خاصة" : "عامة"}</span>
        <span class="room-live-count"><i></i>فارغة — أنت وحدك</span>
      </span>
      <h3></h3><p></p>
      <span class="room-card-meta"><span class="room-owner"><i></i><span></span></span><span class="room-enter">${room.id === roomState.activeRoomId ? "أنت هنا" : "دخول"}</span></span>
      <span class="room-age"></span>`;
    card.querySelector("h3").textContent = room.name;
    card.querySelector("p").textContent = room.topic || "غرفة صوتية";
    card.querySelector(".room-owner span").textContent = relation;
    card.querySelector(".room-age").textContent = roomAgeLabel(room);
    card.addEventListener("click", () => selectRoom(room.id));
    elements.roomsGrid.append(card);
  });
}
function micState() {
  if (!microphone.stream) return "off";
  return microphone.muted ? "muted" : "on";
}
let selectedSeatNumber = null;
function closeSeatMenu() {
  selectedSeatNumber = null;
  if (elements.seatMenu) elements.seatMenu.hidden = true;
}
function openSeatMenu(num) {
  const room = activeRoom();
  if (num === sanitizeCurrentSeat(room.currentSeat, room.lockedSeats || [])) { closeSeatMenu(); return; }
  selectedSeatNumber = num;
  const locked = (room.lockedSeats || []).includes(num);
  const canManage = isRoomOwner(room) || isRoomSupervisor(room);
  elements.seatMenuTitle.textContent = `مقعد المايك ${num}${locked ? " — مقفل" : ""}`;
  elements.seatMove.disabled = locked;
  elements.seatMove.textContent = "انتقال";
  elements.seatLock.disabled = !canManage;
  elements.seatLock.textContent = locked ? "فتح" : "إغلاق";
  elements.seatLock.title = canManage ? "" : "الإغلاق والفتح لصاحب الغرفة أو المشرف";
  elements.seatMenu.hidden = false;
}
function renderSeats() {
  elements.seats.replaceChildren();
  if (enteredRoomId !== activeRoom().id) { closeSeatMenu(); return; }
  const state = micState();
  const room = activeRoom();
  room.currentSeat = sanitizeCurrentSeat(room.currentSeat, room.lockedSeats || []);
  const lockedSeats = new Set(Array.isArray(room.lockedSeats) ? room.lockedSeats : []);
  const emptySeat = (num) => {
    const locked = lockedSeats.has(num);
    const seat = document.createElement("button");
    seat.type = "button";
    seat.className = `seat empty mic-seat-empty${locked ? " seat-locked" : ""} seat-manageable`;
    seat.title = locked ? "مقعد مقفل — اضغط لعرض الخيارات" : "مقعد مايك فارغ — اضغط للانتقال أو الإغلاق";
    seat.setAttribute("aria-label", `خيارات مقعد المايك ${num}${locked ? " المقفل" : ""}`);
    const icon = locked
      ? `<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>`
      : `<svg aria-hidden="true"><use href="#icon-mic"/></svg>`;
    seat.innerHTML = `<div class="seat-avatar empty-avatar">${icon}</div><span class="seat-number">${num}</span>`;
    seat.addEventListener("click", () => openSeatMenu(num));
    return seat;
  };
  const userSeat = (num) => {
    const seat = document.createElement("button");
    seat.type = "button";
    seat.className = `seat owner-seat user-seat current-seat mic-${state}${state === "on" ? " speaking" : ""}`;
    seat.setAttribute("aria-label", `بروفيلك — أنت في مقعد المايك ${num}`);
    const avatar = document.createElement("div"); avatar.className = "seat-avatar owner-avatar";
    avatar.style.setProperty("--seat-a","#7c5cff"); avatar.style.setProperty("--seat-b","#24124f");
    avatar.innerHTML = avatarSvg(0);
    const monogram = document.createElement("span"); monogram.className = "seat-monogram"; monogram.textContent = "أ";
    const micBadge = document.createElement("span");
    micBadge.className = `seat-mic mic-${state}`;
    micBadge.title = state === "on" ? "المايك يعمل" : state === "muted" ? "المايك مكتوم" : "المايك مطفي";
    micBadge.innerHTML = `<svg aria-hidden="true"><use href="#icon-${state === "on" ? "mic" : "mute"}"/></svg>`;
    avatar.append(monogram, micBadge);
    const label = document.createElement("span"); label.className = "seat-number"; label.textContent = String(num);
    seat.append(avatar, label);
    seat.addEventListener("click", () => openProfile(currentUserProfile()));
    return seat;
  };
  for (let num = 1; num <= 10; num += 1) {
    elements.seats.append(num === room.currentSeat ? userSeat(num) : emptySeat(num));
  }
  if (selectedSeatNumber !== null) openSeatMenu(selectedSeatNumber);
}
function renderChat() {
  const room = activeRoom();
  elements.chatMessages.replaceChildren();
  (room.chat || []).slice(-40).forEach((entry) => {
    const line = document.createElement("div");
    line.className = `chat-line${entry.system ? " system" : ""}`;
    const strong = document.createElement("strong"); strong.textContent = `${entry.name}: `;
    strong.title = "فتح البروفيل"; strong.style.cursor = "pointer";
    strong.addEventListener("click", () => openProfile(entry.name === "أنت" ? currentUserProfile() : dreamProfile()));
    line.append(strong, document.createTextNode(entry.text));
    elements.chatMessages.append(line);
  });
  elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
}
function addChat(name, text, system = false) {
  if (isWinChatMessage({ name, text, system })) return; // game results stay in-game/history, never room chat
  const room = activeRoom();
  room.chat = Array.isArray(room.chat) ? room.chat : [];
  const entry = roomChat(name, text, system);
  room.chat.push(entry);
  room.chat = room.chat.slice(-60);
  touchRoom(room);
  saveRooms();
  window.setTimeout(() => {
    const line = document.createElement("div");
    line.className = `chat-line${entry.system ? " system" : ""}`;
    const strong = document.createElement("strong"); strong.textContent = `${entry.name}: `;
    line.append(strong, document.createTextNode(entry.text));
    elements.chatMessages.append(line);
    while (elements.chatMessages.children.length > 40) elements.chatMessages.firstElementChild.remove();
    elements.chatMessages.scrollTop = elements.chatMessages.scrollHeight;
  }, 420);
}
/* ---------- الخاص والمتابعة والبروفيل ---------- */
const SOCIAL_KEY = "dream-social-v1";
function loadSocialState() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SOCIAL_KEY) || "null");
    if (parsed && typeof parsed === "object") {
      return {
        following: sanitizeIdList(parsed.following).filter((id) => id !== CURRENT_USER_ID),
        privateChats: parsed.privateChats && typeof parsed.privateChats === "object" ? parsed.privateChats : {}
      };
    }
  } catch (_) {}
  return { following: [], privateChats: {} };
}
let socialState = loadSocialState();
let profileUser = null;
let privateUser = null;
function saveSocialState() {
  try { window.localStorage.setItem(SOCIAL_KEY, JSON.stringify(socialState)); } catch (_) {}
}
function currentUserProfile() {
  return { id: CURRENT_USER_ID, name: "أنت", meta: "بروفيلك في Dream", initial: "أ" };
}
function dreamProfile() {
  return { id: "dream-demo", name: "Dream", meta: "صاحب الغرف التجريبية", initial: "D" };
}
function roomOwnerProfile(room = activeRoom()) {
  if (isRoomOwner(room)) return currentUserProfile();
  if (room.ownerId === "dream-demo") return dreamProfile();
  return { id: room.ownerId || "unknown", name: "صاحب الغرفة", meta: `صاحب غرفة ${room.name}`, initial: "ص" };
}
function isFollowing(userId) { return socialState.following.includes(userId); }
function renderFollowButton(button, user) {
  if (!button || !user) return;
  const self = user.id === CURRENT_USER_ID;
  const following = isFollowing(user.id);
  button.disabled = self;
  button.setAttribute("aria-pressed", String(following));
  const followLabel = self ? "غرفتك" : following ? `إلغاء متابعة ${user.name}` : `متابعة ${user.name}`;
  button.title = followLabel;
  button.setAttribute("aria-label", followLabel);
  button.innerHTML = `<svg aria-hidden="true"><use href="#icon-follow"/></svg><span>${self ? "غرفتك" : following ? "إلغاء المتابعة" : "متابعة"}</span>`;
}
function renderPrivateButton(button, user) {
  if (!button || !user) return;
  const self = user.id === CURRENT_USER_ID;
  button.disabled = self;
  button.title = self ? "لا يمكنك مراسلة نفسك في الخاص" : `الخاص مع ${user.name}`;
  button.setAttribute("aria-label", button.title);
  button.innerHTML = `<svg aria-hidden="true"><use href="#icon-private"/></svg><span>الخاص</span>`;
}
function renderRoomSocial() {
  const owner = roomOwnerProfile();
  if (elements.roomOwnerName) elements.roomOwnerName.textContent = owner.name;
  const avatar = elements.roomOwnerProfile?.querySelector(".room-owner-avatar");
  if (avatar) avatar.textContent = owner.initial;
  if (elements.roomOwnerProfile) {
    elements.roomOwnerProfile.title = `بروفيل ${owner.name}`;
    elements.roomOwnerProfile.setAttribute("aria-label", `فتح بروفيل ${owner.name}`);
  }
  renderFollowButton(elements.roomFollow, owner);
  renderPrivateButton(elements.roomPrivate, owner);
  if (elements.sidePrivate) {
    elements.sidePrivate.disabled = owner.id === CURRENT_USER_ID;
    elements.sidePrivate.title = elements.roomPrivate?.title || "الخاص";
    elements.sidePrivate.setAttribute("aria-label", elements.sidePrivate.title);
  }
  if (profileUser) {
    renderFollowButton(elements.profileFollow, profileUser);
    renderPrivateButton(elements.profilePrivate, profileUser);
  }
}
function toggleFollow(user) {
  if (!user || user.id === CURRENT_USER_ID) return;
  socialState.following = toggleFollowId(socialState.following, user.id);
  saveSocialState(); renderRoomSocial();
  showToast(isFollowing(user.id) ? `تتابع ${user.name} الآن` : `ألغيت متابعة ${user.name}`);
}
function openProfile(user) {
  profileUser = user;
  elements.profileAvatar.textContent = user.initial;
  elements.profileName.textContent = user.name;
  elements.profileMeta.textContent = user.id === CURRENT_USER_ID ? "هذا بروفيلك — لا يمكنك متابعة نفسك أو مراسلتها"
    : `${user.meta} · ${isFollowing(user.id) ? "تتابعه" : "لا تتابعه بعد"}`;
  renderRoomSocial();
  elements.profileOverlay.hidden = false;
}
function closeProfile() { elements.profileOverlay.hidden = true; }
function privateThread(userId) {
  if (!Array.isArray(socialState.privateChats[userId])) socialState.privateChats[userId] = [];
  return socialState.privateChats[userId];
}
function renderPrivateMessages() {
  elements.privateMessages.replaceChildren();
  if (!privateUser) return;
  const thread = privateThread(privateUser.id);
  if (!thread.length) {
    const empty = document.createElement("p"); empty.className = "private-empty";
    empty.textContent = `ابدأ محادثة خاصة مع ${privateUser.name}. الرسائل محفوظة محلياً في هذا النموذج.`;
    elements.privateMessages.append(empty); return;
  }
  thread.slice(-80).forEach((entry) => {
    const line = document.createElement("div");
    line.className = `private-line${entry.from === CURRENT_USER_ID ? " mine" : ""}`;
    line.textContent = entry.text;
    elements.privateMessages.append(line);
  });
  elements.privateMessages.scrollTop = elements.privateMessages.scrollHeight;
}
function openPrivate(user) {
  if (!user || user.id === CURRENT_USER_ID) { showToast("لا يمكنك مراسلة نفسك في الخاص"); return; }
  privateUser = user;
  elements.privateTitle.textContent = `الخاص — ${user.name}`;
  elements.privateMeta.textContent = "محادثة خاصة محلية نظيفة";
  closeProfile();
  renderPrivateMessages();
  elements.privateOverlay.hidden = false;
  window.setTimeout(() => elements.privateInput.focus(), 30);
}
function closePrivate() { elements.privateOverlay.hidden = true; }

/* ---------- مشغل موسيقى الغرفة: ملفات الهاتف + IndexedDB ---------- */
const MUSIC_DB_NAME = "dream-room-music";
const MUSIC_STORE = "tracks";
const MUSIC_EXTENSIONS = new Set(["mp3","wav","ogg","oga","m4a","aac","flac","opus","webm","amr","aiff","aif","wma"]);
const MUSIC_MIME_BY_EXT = { mp3:"audio/mpeg", wav:"audio/wav", ogg:"audio/ogg", oga:"audio/ogg", m4a:"audio/mp4", aac:"audio/aac", flac:"audio/flac", opus:"audio/opus", webm:"audio/webm", amr:"audio/amr", aiff:"audio/aiff", aif:"audio/aiff", wma:"audio/x-ms-wma" };
let musicTracks = [];
let musicCurrentId = null;
let musicObjectUrl = null;
let musicDbPromise = null;
let musicDucked = false;
function musicExtension(name) { return String(name || "").split(".").pop().toLowerCase(); }
function isAcceptedMusicFile(file) {
  return Boolean(file) && (String(file.type || "").startsWith("audio/") || MUSIC_EXTENSIONS.has(musicExtension(file.name)));
}
function musicCanPlay(file) {
  const type = file.type || MUSIC_MIME_BY_EXT[musicExtension(file.name)] || "";
  return Boolean(type && elements.roomMusicAudio.canPlayType(type));
}
function openMusicDb() {
  if (!("indexedDB" in window)) return Promise.reject(new Error("IndexedDB unavailable"));
  if (!musicDbPromise) {
    musicDbPromise = new Promise((resolve, reject) => {
      const request = window.indexedDB.open(MUSIC_DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(MUSIC_STORE)) db.createObjectStore(MUSIC_STORE, { keyPath: "id" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return musicDbPromise;
}
async function musicDbRequest(mode, action) {
  const db = await openMusicDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(MUSIC_STORE, mode);
    const request = action(tx.objectStore(MUSIC_STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    tx.onerror = () => reject(tx.error);
  });
}
function formatMusicTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
function formatFileSize(bytes) {
  if (!Number.isFinite(bytes)) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
function currentMusicTrack() { return musicTracks.find((track) => track.id === musicCurrentId) || null; }
function setMusicStatus(text) { if (elements.musicStatus) elements.musicStatus.textContent = text; }
function renderMusicPlayer() {
  const audioEl = elements.roomMusicAudio;
  const track = currentMusicTrack();
  elements.musicNowTitle.textContent = track ? track.name : "لا يوجد مقطع مختار";
  elements.musicPlay.textContent = audioEl.paused ? "تشغيل" : "إيقاف";
  elements.musicTime.textContent = `${formatMusicTime(audioEl.currentTime)} / ${formatMusicTime(audioEl.duration)}`;
  if (document.activeElement !== elements.musicProgress) {
    elements.musicProgress.value = Number.isFinite(audioEl.duration) && audioEl.duration > 0
      ? String(Math.round(audioEl.currentTime / audioEl.duration * 1000)) : "0";
  }
  elements.musicPlaylist.replaceChildren();
  if (!musicTracks.length) {
    const empty = document.createElement("li"); empty.className = "music-track";
    empty.textContent = "القائمة فارغة. اضغط «إضافة موسيقى من الهاتف».";
    elements.musicPlaylist.append(empty); return;
  }
  musicTracks.forEach((item) => {
    const row = document.createElement("li");
    row.className = `music-track${item.id === musicCurrentId ? " active" : ""}`;
    const main = document.createElement("button"); main.type = "button"; main.className = "music-track-main";
    const title = document.createElement("strong"); title.textContent = item.name;
    const meta = document.createElement("small");
    meta.textContent = `${musicExtension(item.name).toUpperCase() || "AUDIO"} · ${formatFileSize(item.size)}${item.id === musicCurrentId && !audioEl.paused ? " · يعمل الآن" : ""}`;
    main.append(title, meta);
    main.addEventListener("click", () => playMusicTrack(item.id));
    const del = document.createElement("button"); del.type = "button"; del.className = "music-delete"; del.textContent = "حذف";
    del.setAttribute("aria-label", `حذف ${item.name}`);
    del.addEventListener("click", () => deleteMusicTrack(item.id));
    row.append(main, del);
    elements.musicPlaylist.append(row);
  });
}
async function loadMusicTracks() {
  try {
    const rows = await musicDbRequest("readonly", (store) => store.getAll());
    musicTracks = (Array.isArray(rows) ? rows : []).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    setMusicStatus(musicTracks.length ? `${musicTracks.length} مقطع محفوظ في هذا الجهاز.` : "لا توجد مقاطع بعد.");
  } catch (_) {
    musicTracks = [];
    setMusicStatus("الحفظ الدائم غير متاح في هذا المتصفح؛ المقاطع المضافة ستبقى لهذه الجلسة فقط.");
  }
  renderMusicPlayer();
}
async function addMusicFiles(fileList) {
  const files = [...(fileList || [])];
  if (!files.length) return;
  let added = 0; const unsupported = []; const rejected = [];
  for (const file of files) {
    if (!isAcceptedMusicFile(file)) { rejected.push(file.name); continue; }
    if (!musicCanPlay(file)) { unsupported.push(file.name); continue; }
    const track = {
      id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      name: file.name, type: file.type || MUSIC_MIME_BY_EXT[musicExtension(file.name)] || "",
      size: file.size, createdAt: Date.now() + added, blob: file
    };
    try { await musicDbRequest("readwrite", (store) => store.put(track)); }
    catch (_) { /* session-only fallback: keep blob in memory */ }
    musicTracks.push(track); added += 1;
  }
  const notes = [];
  if (added) notes.push(`أضيف ${added} مقطع. اضغط تشغيل عندما تريد، لن يبدأ وحده.`);
  if (unsupported.length) notes.push(`المتصفح لا يدعم تشغيل: ${unsupported.join("، ")}. جرّب MP3 أو WAV أو OGG أو M4A.`);
  if (rejected.length) notes.push(`ليست ملفات صوت: ${rejected.join("، ")}.`);
  setMusicStatus(notes.join(" ") || "لم يُضف أي مقطع.");
  renderMusicPlayer();
}
function revokeMusicObjectUrl() {
  if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl);
  musicObjectUrl = null;
}
async function playMusicTrack(id) {
  const track = musicTracks.find((item) => item.id === id);
  if (!track) return;
  const audioEl = elements.roomMusicAudio;
  if (musicCurrentId !== id || !audioEl.src) {
    audioEl.pause(); revokeMusicObjectUrl();
    musicCurrentId = id;
    musicObjectUrl = URL.createObjectURL(track.blob);
    audioEl.src = musicObjectUrl;
    audioEl.load();
  }
  try {
    await audioEl.play();
    setMusicStatus(`يعمل الآن: ${track.name}`);
  } catch (_) {
    setMusicStatus(`تعذر تشغيل ${track.name}. قد تكون الصيغة غير مدعومة في هذا المتصفح.`);
  }
  renderMusicPlayer();
}
async function toggleRoomMusic() {
  const audioEl = elements.roomMusicAudio;
  if (!musicTracks.length) { setMusicStatus("أضف موسيقى من هاتفك أولاً."); return; }
  if (!musicCurrentId) { await playMusicTrack(musicTracks[0].id); return; }
  if (audioEl.paused) {
    try { await audioEl.play(); } catch (_) { setMusicStatus("تعذر تشغيل المقطع الحالي في هذا المتصفح."); }
  } else audioEl.pause();
  renderMusicPlayer();
}
function stepMusicTrack(direction) {
  if (!musicTracks.length) return;
  const index = Math.max(0, musicTracks.findIndex((track) => track.id === musicCurrentId));
  const next = musicTracks[(index + direction + musicTracks.length) % musicTracks.length];
  playMusicTrack(next.id);
}
async function deleteMusicTrack(id) {
  const track = musicTracks.find((item) => item.id === id);
  if (!track) return;
  if (musicCurrentId === id) {
    elements.roomMusicAudio.pause();
    elements.roomMusicAudio.removeAttribute("src");
    elements.roomMusicAudio.load();
    revokeMusicObjectUrl();
    musicCurrentId = null;
  }
  musicTracks = musicTracks.filter((item) => item.id !== id);
  try { await musicDbRequest("readwrite", (store) => store.delete(id)); } catch (_) {}
  setMusicStatus(`حُذف ${track.name} من قائمة الغرفة.`);
  renderMusicPlayer();
}
function pauseRoomMusicForGame() {
  if (!elements.roomMusicAudio.paused) {
    elements.roomMusicAudio.pause();
    setMusicStatus("أُوقفت موسيقى الغرفة عند دخول اللعبة حتى لا تتعارض مع موسيقى اللعبة.");
    renderMusicPlayer();
  }
}
function setRoomMusicDucked(ducked) {
  musicDucked = Boolean(ducked);
  const base = Number(elements.musicPlayerVolume.value || 80) / 100;
  elements.roomMusicAudio.volume = musicDucked ? base * 0.25 : base;
}
function openMusicPlayer() {
  elements.musicOverlay.hidden = false;
  renderMusicPlayer();
}
function closeMusicPlayer() { elements.musicOverlay.hidden = true; }


function fillRoomSettings() {
  const room = activeRoom();
  elements.settingsRoomName.value = room.name;
  elements.settingsRoomTopic.value = room.topic || "";
  elements.settingsRoomPrivacy.value = room.privacy;
  elements.settingsRoomPassword.value = room.password || "";
  const editable = isRoomOwner(room) || isRoomSupervisor(room);
  [elements.settingsRoomName,elements.settingsRoomTopic,elements.settingsRoomPrivacy,elements.settingsRoomPassword,
   elements.regenerateInviteButton].forEach((el)=>{ el.disabled = !editable; });
  elements.deleteRoomButton.disabled = !isRoomOwner(room);
  elements.roomSettingsForm.querySelector('button[type="submit"]').disabled = !editable;
  elements.roomSettingsHint.textContent = isRoomOwner(room) ? "أنت صاحب هذه الغرفة"
    : isRoomSupervisor(room) ? "عندك إشراف على هذه الغرفة" : "الإعدادات لصاحب الغرفة أو المشرف عليها";
}
/* screen-state:start — pure logic, unit-tested in npm test */
function screenVisibility(nextScreen, game) {
  return {
    rooms: nextScreen === "home",
    room: nextScreen !== "home",
    roomHead: nextScreen === "room" || nextScreen === "games",
    roomTabs: nextScreen === "games",
    roomMain: nextScreen === "room",
    games: nextScreen === "games" || nextScreen === "game",
    gamesList: nextScreen === "games",
    gameBack: nextScreen === "game",
    openPanel: nextScreen === "game" ? game : null
  };
}
/* screen-state:end */
function setChatComposer(open, focus = false) {
  if (!elements.chatForm) return;
  elements.chatForm.hidden = !open;
  document.body.classList.toggle("chat-composer-open", Boolean(open && screen === "room"));
  elements.toolbarChat?.setAttribute("aria-expanded", String(Boolean(open)));
  if (open && focus) window.setTimeout(() => elements.chatInput?.focus(), 30);
}
function applyScreen() {
  const entered = enteredRoomId !== null && enteredRoomId === activeRoom().id;
  if (!entered) { screen = "home"; openGame = null; roomView = "room"; }
  const vis = screenVisibility(screen, openGame);
  document.body.dataset.screen = screen;
  document.body.classList.toggle("in-room", entered);
  if (elements.roomsSection) elements.roomsSection.hidden = !vis.rooms;
  if (elements.roomSectionEl) elements.roomSectionEl.hidden = !vis.room;
  const roomHead = document.querySelector(".room-head");
  if (roomHead) roomHead.hidden = !vis.roomHead;
  if (elements.roomViewTabs) elements.roomViewTabs.hidden = !vis.roomTabs;
  if (elements.roomMainView) elements.roomMainView.hidden = !vis.roomMain;
  if (elements.roomGames) elements.roomGames.hidden = !vis.games;
  if (elements.gamesHead) elements.gamesHead.hidden = !vis.gamesList;
  if (elements.gameCards) elements.gameCards.hidden = !vis.gamesList;
  if (elements.gameBack) elements.gameBack.hidden = !vis.gameBack;
  document.querySelectorAll("[data-game-panel]").forEach((panel) => {
    const active = vis.openPanel !== null && panel.dataset.gamePanel === vis.openPanel;
    panel.hidden = !active;
    panel.classList.toggle("active", active);
  });
  document.querySelectorAll("[data-game-tab]").forEach((tab) => {
    tab.classList.toggle("active", screen === "game" && tab.dataset.gameTab === openGame);
  });
  document.querySelectorAll("[data-room-view]").forEach((button) => {
    const active = (screen === "games" || screen === "game") ? button.dataset.roomView === "games" : button.dataset.roomView === "room";
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  if (elements.enterRoom) elements.enterRoom.hidden = true;
  if (elements.enableMic) elements.enableMic.hidden = screen !== "room";
  if (elements.micPanel) elements.micPanel.hidden = !(screen === "room" && microphone.stream);
  if (screen !== "room") {
    elements.roomSettingsForm.hidden = true;
    if (elements.emojiRow) elements.emojiRow.hidden = true;
    elements.emojiToggle?.setAttribute("aria-expanded", "false");
    setChatComposer(false);
  }
  if (screen !== "game") audio.leaveGame();
}
function goToScreen(next, game = null) {
  if (next === "game") pauseRoomMusicForGame();
  closeSeatMenu();
  screen = next;
  openGame = next === "game" ? game : null;
  roomView = (next === "games" || next === "game") ? "games" : "room";
  applyScreen();
  window.scrollTo({ top: 0, behavior: "auto" });
}
function setRoomView(view) {
  if (enteredRoomId !== activeRoom().id) { applyScreen(); return; }
  goToScreen(view === "games" ? "games" : "room");
}
function exitRoom() {
  if (microphone.stream) stopMicrophone(false);
  enteredRoomId = null; micToolsRevealed = false; openGame = null; roomView = "room"; screen = "home";
  elements.roomSettingsForm.hidden = true;
  closeSeatMenu(); closeProfile(); closePrivate(); closeMusicPlayer();
  audio.leaveGame();
  renderActiveRoom();
  window.scrollTo({ top: 0, behavior: "auto" });
}
function renderActiveRoom() {
  const room = activeRoom();
  elements.roomTitle.textContent = room.name;
  elements.roomTopic.textContent = room.topic || "غرفة صوتية";
  elements.roomPrivacyBadge.className = `privacy-badge${room.privacy === "private" ? " private" : ""}`;
  elements.roomPrivacyBadge.innerHTML = `<svg aria-hidden="true"><use href="#icon-${room.privacy === "private" ? "lock" : "globe"}"/></svg>${room.privacy === "private" ? "غرفة خاصة" : "غرفة عامة"}`;
  elements.roomInviteBadge.textContent = room.privacy === "private" ? room.inviteCode : "دخول مفتوح";
  elements.listenersCount.textContent = "أنت وحدك في الغرفة";
  if (elements.roomIdLabel) elements.roomIdLabel.textContent = `ID: ${room.inviteCode || room.id}`;
  elements.activeRoomGameLabel.textContent = room.name;
  const entered = enteredRoomId === room.id;
  document.body.classList.toggle("mic-tools-open", entered && Boolean(microphone.stream));
  applyScreen();
  renderRooms(); renderSeats(); renderChat(); renderRoomSocial(); fillRoomSettings(); saveRooms();
  const roomSection=document.querySelector("#room");
  if(roomSection && !prefersReducedMotion){ roomSection.classList.remove("room-enter"); void roomSection.offsetWidth; roomSection.classList.add("room-enter"); }
}
async function selectRoom(roomId, viaInvite = false) {
  const room = roomState.rooms.find((item) => item.id === roomId);
  if (!room) return false;
  await audio.ensure();
  if (!roomIsAccessible(room) && !viaInvite) {
    const password = window.prompt(`غرفة «${room.name}» خاصة. أدخل كلمة السر أو استخدم رمز الدعوة:`);
    if (password === null) return false;
    const enteredCode = password.trim().toUpperCase();
    const validPasswords = [room.password, ...(Array.isArray(room.alternatePasswords) ? room.alternatePasswords : [])];
    const validInviteCodes = [room.inviteCode, ...(Array.isArray(room.alternateInviteCodes) ? room.alternateInviteCodes : [])];
    if (!validPasswords.includes(password) && !validInviteCodes.includes(enteredCode)) {
      showToast("كلمة السر أو رمز الدعوة غير صحيح"); audio.play("lose"); return false;
    }
    unlockedRooms.add(room.id);
  }
  if (viaInvite) unlockedRooms.add(room.id);
  roomState.activeRoomId = room.id;
  touchRoom(room);
  enteredRoomId = room.id; micToolsRevealed = false; roomView = "room"; screen = "room"; openGame = null;
  elements.roomSettingsForm.hidden = true;
  renderActiveRoom();
  audio.play("chip");
  showToast(`دخلت غرفة ${room.name}`);
  window.scrollTo({ top: 0, behavior: "auto" });
  return true;
}
document.querySelectorAll("[data-room-section]").forEach((button) => {
  button.addEventListener("click", () => {
    roomSection = button.dataset.roomSection;
    renderRooms(); // only the chosen section's rooms are shown
  });
});
document.querySelectorAll("[data-room-view]").forEach((button) => {
  button.addEventListener("click", () => {
    if (enteredRoomId !== activeRoom().id) return; // games slot exists only inside a room
    setRoomView(button.dataset.roomView);
  });
});
async function openOwnRoomSettings() {
  const mine = ownedRoom(roomState.rooms);
  if (!mine) return false;
  elements.createRoomForm.hidden = true;
  showToast("عندك غرفة واحدة بالفعل");
  const entered = await selectRoom(mine.id, true);
  if (entered) {
    fillRoomSettings();
    elements.roomSettingsForm.hidden = false;
    elements.settingsRoomName.focus();
  }
  return entered;
}
elements.createRoomToggle.addEventListener("click", async () => {
  await audio.ensure();
  if (!canCreateRoom(roomState.rooms)) { await openOwnRoomSettings(); return; }
  elements.createRoomForm.hidden = !elements.createRoomForm.hidden;
  if (!elements.createRoomForm.hidden) elements.newRoomName.focus();
});
elements.createRoomCancel.addEventListener("click", () => { elements.createRoomForm.hidden = true; });
elements.newRoomPrivacy.addEventListener("change", () => {
  elements.newRoomPasswordWrap.hidden = elements.newRoomPrivacy.value !== "private";
});
elements.createRoomForm.addEventListener("submit", async (event) => {
  event.preventDefault(); await audio.ensure();
  if (!canCreateRoom(roomState.rooms)) { await openOwnRoomSettings(); return; }
  const name = elements.newRoomName.value.trim();
  if (!name) return;
  const privacy = elements.newRoomPrivacy.value;
  const password = elements.newRoomPassword.value.trim();
  if (privacy === "private" && password.length < 3) { showToast("اختر كلمة سر من 3 أحرف على الأقل"); return; }
  const room = {
    id:`room-${Date.now()}`, name, topic:elements.newRoomTopic.value.trim() || "غرفة صوتية جديدة",
    privacy, password:privacy === "private" ? password : "", inviteCode:makeInviteCode(),
    owner:"أنت", ownerId:CURRENT_USER_ID, supervisorIds:[], adminIds:[], lockedSeats:[], currentSeat:3,
    createdAt:new Date().toISOString(), updatedAt:new Date().toISOString(), lastActivityAt:new Date().toISOString(), mine:true,
    listeners:1, seed:roomState.rooms.length,
    colors:privacy === "private" ? ["rgba(92,56,5,.52)","rgba(10,8,18,.96)"] : ["rgba(76,43,179,.52)","rgba(9,11,24,.92)"],
    chat:[]
  };
  roomState.rooms.unshift(room); unlockedRooms.add(room.id); roomState.activeRoomId = room.id; enteredRoomId = room.id; micToolsRevealed = false; roomView = "room"; screen = "room"; openGame = null; roomSection = "mine";
  elements.createRoomForm.reset(); elements.newRoomPasswordWrap.hidden = true; elements.createRoomForm.hidden = true;
  renderActiveRoom(); audio.play("win");
  showToast(privacy === "private" ? `الغرفة جاهزة. رمز الدعوة ${room.inviteCode}` : "الغرفة جاهزة");
  window.scrollTo({ top: 0, behavior: "auto" });
});
elements.joinRoomForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = elements.joinRoomCode.value.trim().toUpperCase();
  const room = roomState.rooms.find((item)=>item.inviteCode === code
    || (Array.isArray(item.alternateInviteCodes) && item.alternateInviteCodes.includes(code)));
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
  const room = activeRoom(); if (!isRoomOwner(room) && !isRoomSupervisor(room)) return;
  const privacy = elements.settingsRoomPrivacy.value;
  const password = elements.settingsRoomPassword.value.trim();
  if (privacy === "private" && password.length < 3) { showToast("كلمة السر قصيرة"); return; }
  room.name = elements.settingsRoomName.value.trim() || room.name;
  room.topic = elements.settingsRoomTopic.value.trim();
  room.privacy = privacy; room.password = privacy === "private" ? password : "";
  room.alternatePasswords = [];
  if (!room.inviteCode) room.inviteCode = makeInviteCode();
  touchRoom(room);
  renderActiveRoom(); audio.play("win"); showToast("تم حفظ إعدادات الغرفة");
});
elements.copyInviteButton.addEventListener("click", async () => {
  const code = activeRoom().inviteCode;
  try { await navigator.clipboard.writeText(code); showToast(`تم نسخ رمز الدعوة ${code}`); }
  catch (_) { window.prompt("رمز الدعوة:", code); }
});
elements.regenerateInviteButton.addEventListener("click", async () => {
  const room = activeRoom(); if (!isRoomOwner(room) && !isRoomSupervisor(room)) return;
  room.inviteCode = makeInviteCode(); room.alternateInviteCodes = []; touchRoom(room); renderActiveRoom(); showToast(`رمز الدعوة الجديد ${room.inviteCode}`);
});
elements.deleteRoomButton.addEventListener("click", async () => {
  const room = activeRoom(); if (!isRoomOwner(room)) return;
  if (!window.confirm(`حذف غرفة «${room.name}» من هذا الجهاز؟`)) return;
  roomState.rooms = roomState.rooms.filter((item)=>item.id !== room.id);
  if (!roomState.rooms.length) roomState.rooms = defaultRooms();
  roomState.activeRoomId = roomState.rooms[0].id; enteredRoomId = null; micToolsRevealed = false; roomView = "room"; screen = "home"; openGame = null;
  elements.roomSettingsForm.hidden = true; renderActiveRoom(); showToast("تم حذف الغرفة");
});
elements.enterRoom?.addEventListener("click", async () => {
  await selectRoom(activeRoom().id, true);
});
elements.exitRoom?.addEventListener("click", () => { exitRoom(); showToast("خرجت من الغرفة"); });
elements.brand?.addEventListener("click", (event) => {
  event.preventDefault();
  if (enteredRoomId !== null) exitRoom(); else goToScreen("home");
});
elements.gameBack?.addEventListener("click", () => { goToScreen("games"); });
elements.shareRoom?.addEventListener("click", async () => {
  const room = activeRoom();
  const text = `غرفة Dream: ${room.name} — رمز الدعوة ${room.inviteCode}`;
  try { await navigator.clipboard.writeText(text); showToast("تم نسخ بيانات مشاركة الغرفة"); }
  catch (_) { window.prompt("بيانات مشاركة الغرفة:", text); }
});
elements.toolbarGames?.addEventListener("click", () => { if (screen === "room") goToScreen("games"); });
elements.sideGames?.addEventListener("click", () => { if (screen === "room") goToScreen("games"); });
elements.sidePrivate?.addEventListener("click", () => openPrivate(roomOwnerProfile()));
elements.sideGift?.addEventListener("click", () => elements.giftButton?.click());
elements.toolbarMenu?.addEventListener("click", () => { elements.roomSettingsToggle.click(); });
elements.emojiToggle?.addEventListener("click", () => {
  if (!elements.emojiRow) return;
  const open = elements.emojiRow.hidden;
  elements.emojiRow.hidden = !open;
  elements.emojiToggle.setAttribute("aria-expanded", String(open));
  if (open) setChatComposer(true, false);
});
document.querySelectorAll("[data-emoji]").forEach((button) => {
  button.addEventListener("click", () => {
    setChatComposer(true, false);
    elements.chatInput.value += button.dataset.emoji;
    elements.chatInput.focus();
  });
});
elements.toolbarChat?.addEventListener("click", () => {
  const open = Boolean(elements.chatForm?.hidden);
  setChatComposer(open, open);
  if (!open && elements.emojiRow) {
    elements.emojiRow.hidden = true;
    elements.emojiToggle?.setAttribute("aria-expanded", "false");
  }
});
elements.chatInput?.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    setChatComposer(false);
    if (elements.emojiRow) elements.emojiRow.hidden = true;
    elements.emojiToggle?.setAttribute("aria-expanded", "false");
    elements.toolbarChat?.focus();
  }
});
elements.enableMic?.addEventListener("click", async () => {
  if (screen !== "room" || enteredRoomId !== activeRoom().id) return;
  if (!microphone.stream) { await startMicrophone(); return; }
  microphone.muted = !microphone.muted;
  microphone.stream.getAudioTracks().forEach((track) => { track.enabled = !microphone.muted; });
  audio.setDucked(!microphone.muted); setRoomMusicDucked(!microphone.muted);
  setMicButtons(true);
  elements.micStatus.textContent = microphone.muted ? "الميك مكتوم مؤقتاً." : "الميك يعمل للاختبار المحلي فقط، وصوتك لا يُرسل لأي شخص.";
});

elements.seatMenuCancel?.addEventListener("click", closeSeatMenu);
elements.seatMove?.addEventListener("click", () => {
  const room = activeRoom();
  if (selectedSeatNumber === null) return;
  if (!moveToSeat(room, selectedSeatNumber)) { showToast("هذا المقعد مقفل، لا يمكنك الانتقال إليه"); return; }
  touchRoom(room); saveRooms(); closeSeatMenu(); renderSeats();
  showToast(`انتقلت إلى مقعد المايك ${room.currentSeat}`);
});
elements.seatLock?.addEventListener("click", () => {
  const room = activeRoom();
  if (selectedSeatNumber === null) return;
  if (!isRoomOwner(room) && !isRoomSupervisor(room)) { showToast("الإغلاق والفتح لصاحب الغرفة أو المشرف"); return; }
  const current = new Set(Array.isArray(room.lockedSeats) ? room.lockedSeats : []);
  if (current.has(selectedSeatNumber)) current.delete(selectedSeatNumber); else current.add(selectedSeatNumber);
  room.lockedSeats = [...current].filter((n) => n !== room.currentSeat).sort((a, b) => a - b);
  touchRoom(room); saveRooms(); renderSeats();
  showToast(current.has(selectedSeatNumber) ? `تم إغلاق المقعد ${selectedSeatNumber}` : `تم فتح المقعد ${selectedSeatNumber}`);
});
elements.roomOwnerProfile?.addEventListener("click", () => openProfile(roomOwnerProfile()));
elements.roomFollow?.addEventListener("click", () => toggleFollow(roomOwnerProfile()));
elements.roomPrivate?.addEventListener("click", () => openPrivate(roomOwnerProfile()));
elements.roomMusic?.addEventListener("click", openMusicPlayer);
elements.profileClose?.addEventListener("click", closeProfile);
elements.profileFollow?.addEventListener("click", () => toggleFollow(profileUser));
elements.profilePrivate?.addEventListener("click", () => openPrivate(profileUser));
elements.profileOverlay?.addEventListener("click", (event) => { if (event.target === elements.profileOverlay) closeProfile(); });
elements.privateClose?.addEventListener("click", closePrivate);
elements.privateOverlay?.addEventListener("click", (event) => { if (event.target === elements.privateOverlay) closePrivate(); });
elements.privateForm?.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = elements.privateInput.value.trim();
  if (!text || !privateUser) return;
  privateThread(privateUser.id).push({ from: CURRENT_USER_ID, text, at: new Date().toISOString() });
  socialState.privateChats[privateUser.id] = privateThread(privateUser.id).slice(-120);
  saveSocialState(); elements.privateInput.value = ""; renderPrivateMessages();
});
elements.musicClose?.addEventListener("click", closeMusicPlayer);
elements.musicOverlay?.addEventListener("click", (event) => { if (event.target === elements.musicOverlay) closeMusicPlayer(); });
elements.musicFileInput?.addEventListener("change", async () => {
  await addMusicFiles(elements.musicFileInput.files);
  elements.musicFileInput.value = "";
});
elements.musicPlay?.addEventListener("click", toggleRoomMusic);
elements.musicPrev?.addEventListener("click", () => stepMusicTrack(-1));
elements.musicNext?.addEventListener("click", () => stepMusicTrack(1));
elements.musicProgress?.addEventListener("input", () => {
  const audioEl = elements.roomMusicAudio;
  if (Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
    audioEl.currentTime = Number(elements.musicProgress.value) / 1000 * audioEl.duration;
  }
});
elements.musicPlayerVolume?.addEventListener("input", () => setRoomMusicDucked(musicDucked));
["play","pause","timeupdate","loadedmetadata","durationchange"].forEach((name) => {
  elements.roomMusicAudio?.addEventListener(name, renderMusicPlayer);
});
elements.roomMusicAudio?.addEventListener("ended", () => stepMusicTrack(1));
elements.roomMusicAudio?.addEventListener("error", () => {
  if (musicCurrentId) setMusicStatus("تعذر تشغيل هذا المقطع. قد تكون صيغته غير مدعومة في هذا المتصفح.");
  renderMusicPlayer();
});
elements.chatForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = elements.chatInput.value.trim(); if (!text) return;
  await audio.ensure(); addChat("أنت", text); elements.chatInput.value = ""; audio.play("click"); elements.chatInput.focus();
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
  elements.giftOverlay.classList.add("gift-celebrating");
  burstParticles(elements.giftOverlay,16); coinRain(elements.giftOverlay,8);
  audio.setIntensity(0.92,4200); audio.play("gift"); await motionWait(3850);
  elements.giftOverlay.classList.remove("gift-celebrating");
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
  const state = micState();
  if (elements.enableMic) {
    elements.enableMic.setAttribute("aria-pressed", String(state === "on"));
    elements.enableMic.classList.toggle("mic-on", state === "on");
    elements.enableMic.classList.toggle("mic-muted", state === "muted");
    const micLabel = state === "on" ? "كتم الميكروفون" : state === "muted" ? "تشغيل الميكروفون" : "تفعيل الميكروفون";
    elements.enableMic.title = micLabel;
    elements.enableMic.setAttribute("aria-label", micLabel);
    elements.enableMic.innerHTML = `<svg aria-hidden="true"><use href="#icon-${state === "on" ? "mic" : "mute"}"/></svg><span>${state === "on" ? "كتم" : state === "muted" ? "تشغيل" : "مايك"}</span>`;
  }
  document.body.classList.toggle("mic-tools-open", Boolean(microphone.stream));
  if (elements.micPanel) elements.micPanel.hidden = !(screen === "room" && microphone.stream);
  if (enteredRoomId !== null && enteredRoomId === activeRoom().id) renderSeats();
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

function microphoneErrorMessage(error) {
  if (!window.isSecureContext) return "الميكروفون يحتاج فتح Dream عبر HTTPS أو localhost، ولا يعمل من ملف محلي داخل بعض التطبيقات.";
  if (error?.name === "NotAllowedError" || error?.name === "SecurityError") return "تم رفض إذن الميكروفون. اسمح به من إعدادات المتصفح/التطبيق ثم اضغط تشغيل المايك من جديد.";
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") return "لم يعثر الهاتف على ميكروفون متاح.";
  if (error?.name === "NotReadableError" || error?.name === "TrackStartError") return "الميكروفون مستعمل في تطبيق آخر أو تعذر فتحه. أغلق التطبيق الآخر ثم حاول من جديد.";
  return "لم يتم تشغيل الميك. تحقق من الإذن، أو افتح النسخة عبر HTTPS/localhost.";
}
async function requestDreamMicrophone() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
  } catch (error) {
    if (error?.name !== "OverconstrainedError" && error?.name !== "ConstraintNotSatisfiedError") throw error;
    return requestDreamMicrophoneFallback();
  }
}
async function requestDreamMicrophoneFallback() {
  // Some Android WebViews reject enhanced constraints; retry with the plain microphone.
  return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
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
    microphone.stream = await requestDreamMicrophone();
    const ready = await audio.ensure();
    if (!ready || !audio.context) throw new Error("تعذر فتح محرك الصوت");
    microphone.source = audio.context.createMediaStreamSource(microphone.stream);
    microphone.analyser = audio.context.createAnalyser();
    microphone.analyser.fftSize = 1024;
    microphone.analyser.smoothingTimeConstant = 0.72;
    microphone.source.connect(microphone.analyser); // لا نصل الميك بالسماعة حتى لا يحدث صدى.
    microphone.muted = false; audio.setDucked(true); setRoomMusicDucked(true);
    setMicButtons(true);
    elements.micStatus.textContent = "الميك يعمل للاختبار المحلي فقط، وصوتك لا يُرسل لأي شخص.";
    addChat("Dream", "بدأت اختبار الميكروفون محلياً", true);
    updateMicMeter();
  } catch (error) {
    console.warn("تعذر تشغيل الميكروفون.", error);
    stopMicrophone(false);
    elements.micStatus.textContent = microphoneErrorMessage(error);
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
  microphone.muted = false; audio.setDucked(false); setRoomMusicDucked(false);
  elements.micLevel.style.width = "0%";
  setMicButtons(false);
setRoomMusicDucked(false);
loadMusicTracks();
renderAudioControls();
  elements.micStatus.textContent = "الميك مغلق. لن يعمل إلا إذا ضغطت الزر.";
  if (announce) addChat("Dream", "أوقفت اختبار الميكروفون.", true);
}

elements.micStart.addEventListener("click", startMicrophone);
elements.micStop.addEventListener("click", () => stopMicrophone(true));
elements.micMute.addEventListener("click", () => {
  if (!microphone.stream) return;
  microphone.muted = !microphone.muted;
  microphone.stream.getAudioTracks().forEach((track) => { track.enabled = !microphone.muted; });
  audio.setDucked(!microphone.muted); setRoomMusicDucked(!microphone.muted);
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
    if (enteredRoomId !== activeRoom().id || screen !== "games") return;
    await audio.ensure();
    goToScreen("game", tab.dataset.gameTab);
    const panel = document.querySelector(`[data-game-panel="${tab.dataset.gameTab}"]`);
    if (panel && !prefersReducedMotion) { panel.classList.remove("panel-enter"); void panel.offsetWidth; panel.classList.add("panel-enter"); }
    audio.setCurrentGame(tab.dataset.gameTab); audio.setIntensity(0.34,1800);
    audio.play("click", tab.dataset.gameTab);
  });
});

function renderAudioControls() {
  elements.soundToggle.setAttribute("aria-pressed", String(audio.enabled));
  elements.soundIcon.innerHTML = `<svg aria-hidden="true"><use href="#icon-${audio.enabled ? "sound" : "mute"}"/></svg>`;
  elements.soundText.textContent = audio.enabled ? "صوت" : "مكتوم";
  elements.soundToggle.title = audio.enabled ? "الصوت يعمل" : "الصوت مكتوم";
  elements.soundToggle.setAttribute("aria-label", audio.enabled ? "إيقاف صوت التطبيق" : "تشغيل صوت التطبيق");
  elements.musicToggle.setAttribute("aria-pressed", String(audio.musicEnabled));
  elements.musicToggle.classList.toggle("is-muted", !audio.musicEnabled);
  elements.musicToggleText.textContent = audio.musicEnabled ? "الموسيقى تعمل" : "الموسيقى مكتومة";
  elements.sfxToggle.setAttribute("aria-pressed", String(audio.sfxEnabled));
  elements.sfxToggle.classList.toggle("is-muted", !audio.sfxEnabled);
  elements.sfxToggleText.textContent = audio.sfxEnabled ? "المؤثرات تعمل" : "المؤثرات مكتومة";
  elements.volume.value = String(Math.round(audio.volume*100));
  elements.musicVolume.value = String(Math.round(audio.musicVolume*100));
  document.querySelectorAll("[data-game-music]").forEach((button)=>{
    const muted=audio.isGameMusicMuted(button.dataset.gameMusic);
    button.setAttribute("aria-pressed", String(!muted)); button.classList.toggle("is-muted", muted);
    button.innerHTML=`<svg aria-hidden="true"><use href="#icon-${muted?"mute":"music"}"/></svg><span>${muted?"الموسيقى متوقفة":"الموسيقى تعمل"}</span>`;
    button.setAttribute("aria-label", muted?"تشغيل موسيقى هذه اللعبة":"إيقاف موسيقى هذه اللعبة");
  });
  document.querySelectorAll("[data-game-sfx]").forEach((button)=>{
    const muted=audio.isGameSfxMuted(button.dataset.gameSfx);
    button.setAttribute("aria-pressed", String(!muted)); button.classList.toggle("is-muted", muted);
    button.innerHTML=`<svg aria-hidden="true"><use href="#icon-${muted?"mute":"fx"}"/></svg><span>${muted?"المؤثرات متوقفة":"المؤثرات تعمل"}</span>`;
    button.setAttribute("aria-label", muted?"تشغيل مؤثرات التحريك والفوز في هذه اللعبة":"إيقاف مؤثرات التحريك والفوز في هذه اللعبة");
  });
}
elements.soundToggle.addEventListener("click", async () => {
  audio.setEnabled(!audio.enabled); renderAudioControls();
  if (audio.enabled) { await audio.ensure(); audio.play("chip"); }
});
elements.musicToggle.addEventListener("click", async () => {
  audio.setMusicEnabled(!audio.musicEnabled); renderAudioControls();
  if (audio.musicEnabled) { await audio.ensure(); if (audio.activeMusicGame) audio.startMusic(); }
});
elements.sfxToggle.addEventListener("click", async () => {
  audio.setSfxEnabled(!audio.sfxEnabled); renderAudioControls();
  if (audio.sfxEnabled) { await audio.ensure(); audio.play("chip"); }
});
document.querySelectorAll("[data-game-music]").forEach((button)=>{
  button.addEventListener("click", async (event)=>{
    event.stopPropagation();
    const game=button.dataset.gameMusic, muted=!audio.isGameMusicMuted(game);
    audio.setGameMusicMuted(game,muted); renderAudioControls();
    if(!muted){ await audio.ensure(); audio.enterGame(game); showToast("تم تشغيل موسيقى هذه اللعبة"); }
    else showToast("تم إيقاف موسيقى هذه اللعبة فقط");
  });
});
document.querySelectorAll("[data-game-sfx]").forEach((button)=>{
  button.addEventListener("click", async (event)=>{
    event.stopPropagation();
    const game=button.dataset.gameSfx, muted=!audio.isGameSfxMuted(game);
    audio.setGameSfxMuted(game,muted); renderAudioControls();
    if(!muted){ await audio.ensure(); audio.play("chip",game); showToast("تم تشغيل مؤثرات هذه اللعبة"); }
    else showToast("تم إيقاف مؤثرات التحريك والفوز في هذه اللعبة فقط");
  });
});
elements.volume.addEventListener("input", async () => {
  audio.setVolume(Number(elements.volume.value) / 100);
  if (audio.enabled && !audio.context) await audio.ensure();
});
elements.musicVolume.addEventListener("input", async () => {
  audio.setMusicVolume(Number(elements.musicVolume.value) / 100);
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

const OLYMPUS_ATLAS_ORDER = ["crown","bolt","gem","vase","trident","moon","star","ring","hourglass","scatter","orb"];
const OLYMPUS_ATLAS_POS = Object.fromEntries(OLYMPUS_ATLAS_ORDER.map((name,i)=>[name, `${(i%4)*(100/3)}% ${Math.floor(i/4)*50}%`]));
let olympusAtlasReady = null;
function preloadOlympusAtlas() {
  if (!olympusAtlasReady) {
    olympusAtlasReady = new Promise((resolve) => {
      if (!window.DREAM_OLYMPUS_ATLAS) return resolve(false);
      const img = new Image();
      img.src = window.DREAM_OLYMPUS_ATLAS;
      const done = () => resolve(true);
      if (img.decode) img.decode().then(done).catch(done); else { img.onload = done; img.onerror = done; }
    });
  }
  return olympusAtlasReady;
}
if ("requestIdleCallback" in window) window.requestIdleCallback(()=>preloadOlympusAtlas(), { timeout: 1500 });
else window.setTimeout(preloadOlympusAtlas, 350);

function ensureOlympusCells() {
  const host = elements.olympusGrid;
  if (host.children.length === 30 && host.firstElementChild?.firstElementChild?.classList.contains("olympus-sprite")) return host;
  host.replaceChildren();
  for (let i=0;i<30;i+=1) {
    const cell = document.createElement("div"); cell.className = "olympus-cell";
    const sprite = document.createElement("div"); sprite.className = "olympus-sprite"; sprite.setAttribute("aria-hidden","true");
    const label = document.createElement("span"); label.className = "orb-value"; label.hidden = true;
    cell.append(sprite, label); host.append(cell);
  }
  return host;
}
// Returns indexes whose symbol changed (for drop animation). No DOM creation, no <img>, no src changes.
function renderOlympus(grid, winningIndexes = new Set()) {
  const host = ensureOlympusCells();
  const changed = [];
  for (let index=0; index<30; index+=1) {
    const cell = grid[index], div = host.children[index], sprite = div.children[0], label = div.children[1];
    const key = cell.type === "orb" ? `orb:${cell.value}` : `${cell.type}:${cell.icon}`;
    if (div.dataset.key !== key) {
      div.dataset.key = key;
      sprite.style.backgroundPosition = OLYMPUS_ATLAS_POS[cell.type === "orb" ? "orb" : cell.icon] || "0% 0%";
      if (cell.type === "orb") { label.textContent = cell.icon; label.hidden = false; }
      else if (!label.hidden) label.hidden = true;
      div.setAttribute("aria-label", cell.type === "orb" ? `مضاعف ${cell.value}` : cell.id);
      changed.push(index);
    }
    div.classList.toggle("scatter", cell.type === "scatter");
    div.classList.toggle("orb", cell.type === "orb");
    div.classList.toggle("win", winningIndexes.has(index));
  }
  return changed;
}

/* One rAF loop drives every Olympus phase (drop / win / explode / cascade / waits). */
const olympusMotion = { raf: 0, last: 0, tasks: new Set(), waiters: [] };
const olympusFpsMeter = (() => {
  if (!/[?&]fps=1\b/.test(window.location.search)) return null;
  const el = document.createElement("div"); el.className = "fps-meter"; el.textContent = "FPS —";
  document.body.append(el); return el;
})();
function olympusTick(now) {
  olympusMotion.raf = 0;
  const dtMs = olympusMotion.last ? now - olympusMotion.last : 16.7;
  olympusMotion.last = now;
  noteOlympusFrame(dtMs);
  if (olympusFpsMeter) olympusFpsMeter.textContent = `FPS ${Math.round(1000/Math.max(1,olympusPerf.emaMs))} · L${olympusPerf.level}`;
  for (const task of [...olympusMotion.tasks]) {
    const t = (now - task.start - task.delay) / task.duration;
    if (t < 0) continue;
    if (t >= 1) {
      task.el.style.transform = task.endTransform; task.el.style.opacity = task.endOpacity;
      olympusMotion.tasks.delete(task); task.resolve();
    } else {
      const frames = task.frames;
      let i = 0; while (i < frames.length - 2 && t > frames[i+1][0]) i += 1;
      const a = frames[i], b = frames[i+1], span = Math.max(0.0001, b[0]-a[0]);
      let local = Math.min(1, Math.max(0, (t-a[0])/span)); local = local*local*(3-2*local);
      const y = a[1]+(b[1]-a[1])*local, scale = a[2]+(b[2]-a[2])*local;
      const opacity = a[3]+(b[3]-a[3])*local, rotate = a[4]+(b[4]-a[4])*local;
      task.el.style.transform = `translate3d(0,${y.toFixed(1)}px,0) scale(${scale.toFixed(3)}) rotate(${rotate.toFixed(2)}deg)`;
      task.el.style.opacity = opacity.toFixed(3);
    }
  }
  for (let i=olympusMotion.waiters.length-1;i>=0;i-=1) {
    if (now >= olympusMotion.waiters[i].deadline) { olympusMotion.waiters.splice(i,1)[0].resolve(); }
  }
  if (olympusMotion.tasks.size || olympusMotion.waiters.length) {
    olympusMotion.raf = requestAnimationFrame(olympusTick);
  } else olympusMotion.last = 0;
}
function olympusKick() { if (!olympusMotion.raf) { olympusMotion.last = 0; olympusMotion.raf = requestAnimationFrame(olympusTick); } }
function olympusWait(ms) {
  const duration = prefersReducedMotion ? Math.min(ms, 80) : ms;
  return new Promise((resolve) => { olympusMotion.waiters.push({ deadline: performance.now()+duration, resolve }); olympusKick(); });
}
function animateOlympusCells(indexes, frames, duration, staggerMs = 0, endTransform = "", endOpacity = "") {
  if (prefersReducedMotion || !indexes.length) return Promise.resolve();
  const host = ensureOlympusCells(), now = performance.now();
  const jobs = indexes.map((index, order) => new Promise((resolve) => {
    const el = host.children[index];
    for (const task of [...olympusMotion.tasks]) if (task.el === el) { olympusMotion.tasks.delete(task); task.resolve(); }
    olympusMotion.tasks.add({ el, frames, duration, delay: Math.min(order*staggerMs, olympusPerf.level >= 2 ? 70 : 120), start: now, resolve, endTransform, endOpacity });
  }));
  olympusKick();
  return Promise.all(jobs);
}
const olympusDur = (full, light) => olympusPerf.level >= 2 ? light : olympusPerf.level === 1 ? Math.round((full+light)/2) : full;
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
  busy.olympus = true;
  const panel = document.querySelector("#panel-olympus");
  try {
    await Promise.race([preloadOlympusAtlas(), olympusWait(1100)]);
    await audio.ensure();
    const usingFreeSpin = state.olympusFreeSpins > 0;
    const bet = state.bet;
    if (usingFreeSpin) state.olympusFreeSpins -= 1;
    else if (state.balance < bet) {
      showToast("الرصيد لا يكفي لهذا الرهان"); audio.play("lose","olympus"); return;
    } else state.balance -= bet;
    elements.olympusSpin.disabled = true;
    document.body.classList.add("olympus-running");
    panel?.classList.add("is-playing");
    audio.enterGame("olympus"); audio.setIntensity(usingFreeSpin?0.82:0.68,3600); audio.play("spin","olympus");
    setTextIfChanged(elements.olympusMessage, usingFreeSpin ? "لفة مجانية... البرق يقترب" : "تدور بوابة أوليمبوس...");

    let grid = randomOlympusGrid();
    const scatterCount = grid.filter((cell) => cell.type === "scatter").length;
    const dropped = renderOlympus(grid);
    await animateOlympusCells(dropped, [[0,-54,.94,0,0],[.72,5,1.02,1,0],[1,0,1,1,0]], olympusDur(460,300), 4);

    let baseWin = 0, cascadeCount = 0, orbMultiplier = 0;
    for (let step = 0; step < 12; step += 1) {
      const result = evaluateOlympus(grid);
      if (!result.winningIndexes.size) break;
      cascadeCount += 1;
      const stepWin = bet * result.payoutMultiplier;
      baseWin += stepWin;
      const currentOrbs = grid.filter((cell) => cell.type === "orb").reduce((sum, cell) => sum + cell.value, 0);
      if (currentOrbs) orbMultiplier = Math.max(orbMultiplier, currentOrbs);
      const winIndexes = [...result.winningIndexes];
      renderOlympus(grid, result.winningIndexes);
      setTextIfChanged(elements.olympusMessage, `تتابع ${cascadeCount}: ${result.winningSymbols.join(" + ")} = ${formatCoins(stepWin)} عملة`);
      audio.setIntensity(Math.min(0.98,0.72+cascadeCount*0.08),2400);
      audio.play(cascadeCount > 1 ? "bigWin" : "win","olympus");
      burstParticles(panel, olympusPerf.level >= 2 ? 6 : 12);
      await animateOlympusCells(winIndexes, [[0,0,1,1,0],[.45,0,1.13,1,-1.5],[1,0,1.06,1,0]], olympusDur(380,240), 3, "scale(1.06)", "1");
      audio.play("explosion","olympus"); panelFlash(panel,"thunder");
      await animateOlympusCells(winIndexes, [[0,0,1.06,1,0],[.4,0,1.18,1,2],[1,0,.4,0,8]], olympusDur(220,150), 2, "scale(.4)", "0");
      grid = cascadeOlympus(grid, result.winningIndexes);
      const changed = renderOlympus(grid);
      audio.play("lightTick","olympus");
      await animateOlympusCells(changed, [[0,-44,.95,0,0],[.72,4,1.02,1,0],[1,0,1,1,0]], olympusDur(380,260), 4);
    }

    let finalWin = baseWin;
    if (baseWin > 0 && orbMultiplier > 0) {
      if (usingFreeSpin) {
        state.olympusTotalMultiplier += orbMultiplier;
        finalWin = baseWin * state.olympusTotalMultiplier;
        setTextIfChanged(elements.olympusMessage, `كرة مضاعفة +×${orbMultiplier}! المضاعف الكلي ×${state.olympusTotalMultiplier}`);
      } else {
        finalWin = baseWin * orbMultiplier;
        setTextIfChanged(elements.olympusMessage, `مضاعف أوليمبوس ×${orbMultiplier} رفع الفوز!`);
      }
      audio.play("thunder","olympus"); panelFlash(panel,"thunder");
      await olympusWait(olympusPerf.level >= 2 ? 260 : 420);
    } else if (usingFreeSpin && baseWin > 0 && state.olympusTotalMultiplier > 1) {
      finalWin = baseWin * state.olympusTotalMultiplier;
    }

    if (scatterCount >= 4) {
      const awarded = 10 + (scatterCount - 4) * 5;
      state.olympusFreeSpins += awarded;
      if (!usingFreeSpin) state.olympusTotalMultiplier = 1;
      setTextIfChanged(elements.olympusMessage, `${scatterCount} رموز خاصة! ربحت ${awarded} لفات مجانية.`);
      audio.celebrate("olympus",true);
    }
    if (!usingFreeSpin && state.olympusFreeSpins === 0) state.olympusTotalMultiplier = 1;

    if (finalWin > 0) {
      state.balance += Math.round(finalWin);
      if (scatterCount < 4) setTextIfChanged(elements.olympusMessage, `فزت بـ ${formatCoins(finalWin)} عملة${cascadeCount ? ` بعد ${cascadeCount} تتابع` : ""}.`);
      celebratePanel(panel,"olympus",finalWin,finalWin>=bet*25||scatterCount>=4,scatterCount>=4?"لفات مجانية":"فوز أوليمبوس");
      await olympusWait(olympusPerf.level >= 2 ? 420 : 650); // wallet/history/save only after the win motion
      if (!usingFreeSpin) addHistory("رهان بوابة أوليمبوس", -bet);
      addHistory(usingFreeSpin ? "فوز لفة مجانية في أوليمبوس" : "فوز بوابة أوليمبوس", finalWin);
    } else {
      if (scatterCount < 4) setTextIfChanged(elements.olympusMessage, "لا فوز هذه المرة. جرّب تدويرة أخرى.");
      audio.play("lose","olympus"); audio.setIntensity(0.3,1200);
      if (!usingFreeSpin) addHistory("رهان بوابة أوليمبوس", -bet);
      addHistory("أوليمبوس بلا فوز", 0);
    }
  } finally {
    renderWallet();
    elements.olympusSpin.textContent = state.olympusFreeSpins > 0 ? `لفة مجانية (${state.olympusFreeSpins})` : "تدوير";
    elements.olympusSpin.disabled = false;
    panel?.classList.remove("is-playing");
    document.body.classList.remove("olympus-running");
    busy.olympus = false;
  }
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
  const host = elements.fruitGrid;
  if (host.children.length !== fruitPartyFruits.length) {
    host.replaceChildren();
    fruitPartyFruits.forEach((fruit) => {
      const button = document.createElement("button"); button.type = "button";
      button.setAttribute("aria-label", `${fruit.name} مضاعف ${fruit.multiplier}`);
      const badge = document.createElement("span"); badge.className = "fruit-bet-badge"; badge.hidden = true;
      const icon = document.createElement("span"); icon.className = "fruit-icon"; icon.innerHTML = fruitSvg(fruit.icon);
      const name = document.createElement("strong"); name.textContent = fruit.name;
      const multiplier = document.createElement("small"); multiplier.textContent = `×${fruit.multiplier}`;
      button.append(badge, icon, name, multiplier);
      button.addEventListener("click", async () => {
        if (busy.fruitParty) return;
        await audio.ensure();
        if (selectedFruits.has(fruit.id)) selectedFruits.delete(fruit.id);
        else if (selectedFruits.size >= 6) { showToast("تقدر تختار حتى 6 فواكه فقط"); return; }
        else selectedFruits.add(fruit.id);
        audio.play("chip"); renderFruitParty(); updateFruitMessage();
      });
      host.append(button);
    });
  }
  fruitPartyFruits.forEach((fruit, index) => {
    const button = host.children[index];
    button.className = `fruit-tile${selectedFruits.has(fruit.id) ? " selected" : ""}${index === lightIndex ? " light" : ""}${fruit.id === winnerId ? " winner" : ""}`;
    button.disabled = busy.fruitParty;
    button.setAttribute("aria-pressed", String(selectedFruits.has(fruit.id)));
    const badge = button.querySelector(".fruit-bet-badge");
    badge.hidden = !botBets[fruit.id];
    if (botBets[fruit.id]) setTextIfChanged(badge, formatCoins(botBets[fruit.id]));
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
  audio.setCurrentGame("fruitParty"); audio.setIntensity(0.58,12000); audio.play("chip","fruitParty");
  document.querySelector("#panel-fruitParty")?.classList.add("is-playing");

  for (let seconds = 10; seconds >= 1; seconds -= 1) {
    elements.fruitTimer.textContent = `${seconds} ث`;
    elements.fruitMessage.textContent = `الرهانات مفتوحة... الجولة تبدأ بعد ${seconds} ثوانٍ`;
    elements.fruitTimer.classList.toggle("urgent",seconds<=3);
    if (seconds <= 3) { audio.play("countdown","fruitParty"); audio.setIntensity(0.86,4200); }
    await motionWait(1000);
  }

  elements.fruitTimer.textContent = "يدور";
  elements.fruitMessage.textContent = "الضوء يدور حول الفواكه...";
  audio.play("spin","fruitParty"); audio.setIntensity(0.92,5200);

  const winner = weightedPick(fruitPartyFruits.map((fruit) => ({
    ...fruit,
    weight: Math.max(2, Math.round(180 / fruit.multiplier))
  })));
  const winnerIndex = fruitPartyFruits.findIndex((fruit) => fruit.id === winner.id);
  const steps = 30 + randomInt(9);
  const startIndex = ((winnerIndex - (steps % 8)) + 8) % 8;
  const tiles=[...elements.fruitGrid.querySelectorAll(".fruit-tile")];
  for (let step = 0; step <= steps; step += 1) {
    const index = (startIndex + step) % 8;
    tiles.forEach((tile,i)=>tile.classList.toggle("light",i===index));
    audio.play("lightTick","fruitParty");
    const progress = step / steps;
    await motionWait(48 + Math.pow(progress, 2.7) * 330);
  }

  renderFruitParty(winnerIndex, winner.id, botBets);
  elements.fruitTimer.textContent = "انتهت";
  const won = selectedFruits.has(winner.id);
  if (won) {
    const prize = betPerFruit * winner.multiplier;
    credit(prize, `فوز حفلة الفواكه ${winner.name}`);
    elements.fruitMessage.textContent = `${winner.name} فازت! ربحت ${formatCoins(prize)} عملة ×${winner.multiplier}.`;
    celebratePanel(document.querySelector("#panel-fruitParty"),"fruitParty",prize,prize>=totalBet*5,"حفلة الفواكه");
  } else {
    elements.fruitMessage.textContent = `${winner.name} هي النتيجة. ما كانتش ضمن اختياراتك.`;
    audio.play("lose","fruitParty"); audio.setIntensity(0.34,1400);
    addHistory(`حفلة الفواكه: ${winner.name}`, 0);
  }

  await motionWait(1100);
  document.querySelector("#panel-fruitParty")?.classList.remove("is-playing");
  elements.fruitTimer.classList.remove("urgent");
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
  audio.setCurrentGame("luckyFruit"); audio.setIntensity(0.88,5200); audio.play("spin","luckyFruit");
  document.querySelector("#panel-luckyFruit")?.classList.add("is-playing");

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
  const fromRotation=luckyRotation;
  luckyRotation += 6 * 360 + delta;
  const wheel=elements.luckyWheel, pointer=document.querySelector(".wheel-pointer");
  wheel.classList.add("wheel-spinning");
  const duration=prefersReducedMotion?350:4300, started=performance.now();
  let lastSegment=Math.floor(fromRotation/45);
  await new Promise((resolve)=>{
    const frame=(now)=>{
      const t=Math.min(1,(now-started)/duration);
      const eased=1-Math.pow(1-t,4.2); // تسارع سريع ثم تباطؤ طويل مشوّق
      const angle=fromRotation+(luckyRotation-fromRotation)*eased;
      wheel.style.transform=`rotate(${angle}deg)`;
      const seg=Math.floor(angle/45);
      if(seg!==lastSegment){ lastSegment=seg; audio.play("wheelTick","luckyFruit");
        if(pointer&&!prefersReducedMotion){pointer._motion?.cancel();pointer._motion=pointer.animate([{transform:"translateX(-50%) rotate(0deg)"},{transform:"translateX(-50%) rotate(-11deg)",offset:.35},{transform:"translateX(-50%) rotate(5deg)",offset:.7},{transform:"translateX(-50%) rotate(0deg)"}],{duration:150,easing:"ease-out"});} }
      if(t<1 && document.visibilityState==="visible") requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  wheel.style.transform=`rotate(${luckyRotation}deg)`;
  wheel.classList.remove("wheel-spinning");
  audio.play("reelStop","luckyFruit");
  await motionWait(260);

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
    document.querySelector("#panel-luckyFruit")?.classList.toggle("jackpot-glow",result.id==="seventySeven");
    celebratePanel(document.querySelector("#panel-luckyFruit"),"luckyFruit",prize,result.id==="seventySeven",result.id==="seventySeven"?"77 الأسطورية":"فاكهة الحظ");
  } else {
    elements.luckyMessage.textContent = `وقفت على ${result.label}. حظ أوفر في الجولة الجاية.`;
    audio.play("lose","luckyFruit"); audio.setIntensity(0.32,1400);
    addHistory(`فاكهة الحظ: ${result.label}`, 0);
  }

  await motionWait(650);
  document.querySelector("#panel-luckyFruit")?.classList.remove("is-playing","jackpot-glow");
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

function renderClassic(grid, winning = new Set(), spinning = false, landedColumns = new Set()) {
  const host = elements.classicReels;
  if (host.children.length !== 3) {
    host.replaceChildren();
    for (let col=0;col<3;col+=1) {
      const reel = document.createElement("div"); reel.className = "reel";
      for (let row=0;row<3;row+=1) reel.append(document.createElement("div"));
      host.append(reel);
    }
  }
  for (let col=0;col<3;col+=1) {
    const reel = host.children[col];
    reel.className = `reel${spinning && !landedColumns.has(col) ? " spinning" : ""}${landedColumns.has(col) ? " landed" : ""}`;
    for (let row=0;row<3;row+=1) {
      const index=row*3+col, cell=reel.children[row], symbol=grid[index];
      cell.className = `reel-cell${row===1?" center":""}${winning.has(index)?" win":""}`;
      if (cell.dataset.key !== symbol.icon) { cell.dataset.key = symbol.icon; cell.innerHTML = classicSvg(symbol.icon); }
    }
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
  audio.setCurrentGame("classic777"); audio.setIntensity(0.82,4600); audio.play("spin","classic777");
  document.querySelector("#panel-classic777")?.classList.add("is-playing");

  const finalGrid = Array.from({ length: 9 }, randomClassicSymbol);
  const displayGrid=Array.from({length:9},randomClassicSymbol), landed=new Set();
  const stopTimes=prefersReducedMotion?[120,220,320]:[1050,1550,2050], started=Date.now();
  while (landed.size<3) {
    const elapsed=Date.now()-started;
    for(let col=0;col<3;col+=1){
      if(landed.has(col)) continue;
      if(elapsed>=stopTimes[col]){
        landed.add(col);
        for(let row=0;row<3;row+=1) displayGrid[row*3+col]=finalGrid[row*3+col];
        renderClassic(displayGrid,new Set(),true,landed);
        audio.play("reelStop","classic777");
        elements.classicMessage.textContent=col<2?`وقفت البكرة ${col+1}... الباقي يدور`:"وقفت البكرات!";
      } else {
        for(let row=0;row<3;row+=1) displayGrid[row*3+col]=randomClassicSymbol();
      }
    }
    if(landed.size<3){ renderClassic(displayGrid,new Set(),true,landed); audio.play("tick","classic777"); await motionWait(82); }
  }
  renderClassic(finalGrid,new Set(),false,new Set([0,1,2]));
  await motionWait(320);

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
    document.querySelector("#panel-classic777")?.classList.add("jackpot-glow");
    celebratePanel(document.querySelector("#panel-classic777"),"classic777",prize,true,"الجاكبوت");
    audio.play("jackpot","classic777");
  } else if (prize > 0) {
    credit(prize, "فوز الأصلية 777");
    elements.classicMessage.textContent = `خط فائز! ربحت ${formatCoins(prize)} عملة.`;
    celebratePanel(document.querySelector("#panel-classic777"),"classic777",prize,prize>=bet*20,"الأصلية 777");
  } else {
    elements.classicMessage.textContent = "لا خط فائز هذه المرة. الجاكبوت يكبر مع كل تدويرة.";
    audio.play("lose","classic777"); audio.setIntensity(0.32,1400);
    addHistory("الأصلية 777 بلا فوز", 0);
  }

  renderWallet();
  await motionWait(650);
  document.querySelector("#panel-classic777")?.classList.remove("is-playing","jackpot-glow");
  busy.classic777 = false;
  elements.classicSpin.disabled = false;
}

elements.classicSpin.addEventListener("click", playClassic777);

/* ---------- دورة حياة الصوت والصفحة ---------- */
async function unlockAudioFromGesture() {
  if (document.visibilityState !== "visible") return;
  if (!audio.context || audio.resumeOnInteraction || audio.context.state === "suspended") {
    await audio.ensure();
    if (audio.activeMusicGame) audio.startMusic();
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
window.addEventListener("pagehide", () => { saveStateNow();
  stopMicrophone(false);
  audio.stopLongVoices(); audio.stopScheduler(); elements.roomMusicAudio?.pause();
  if (audio.context && audio.context.state === "running") {
    audio.context.suspend().catch(() => {});
  }
});


/* Minimal bridge for the real-server client. Local mode remains intact;
   server mode reuses the full-screen room and games screens without mixing data. */
window.DreamLocal = {
  toast: showToast,
  showHome() {
    if (microphone.stream) stopMicrophone(false);
    enteredRoomId = null; micToolsRevealed = false; openGame = null; roomView = "room"; screen = "home";
    elements.roomSettingsForm.hidden = true; closeSeatMenu(); closeProfile(); closePrivate(); closeMusicPlayer();
    audio.leaveGame(); renderActiveRoom();
  },
  enterRoomShell(roomName) {
    enteredRoomId = activeRoom().id; micToolsRevealed = true; roomView = "room"; screen = "room"; openGame = null;
    renderActiveRoom();
    if (roomName) elements.activeRoomGameLabel.textContent = roomName;
  },
  openGames(roomName) {
    enteredRoomId = activeRoom().id; micToolsRevealed = true;
    if (roomName) elements.activeRoomGameLabel.textContent = roomName;
    goToScreen("games"); renderWallet();
  },
  closeGamesToRoom(roomName) {
    enteredRoomId = activeRoom().id; micToolsRevealed = true;
    goToScreen("room");
    if (roomName) elements.activeRoomGameLabel.textContent = roomName;
  },
  renderLocalWallet: renderWallet,
  localBalance() { return state.balance; },
  stopLocalMicrophone() { if (microphone.stream) stopMicrophone(false); },
  async giftEffect() {
    await audio.ensure();
    elements.giftOverlay.hidden = false; elements.giftOverlay.setAttribute("aria-hidden", "false");
    elements.giftOverlay.classList.add("gift-celebrating");
    burstParticles(elements.giftOverlay, 16); coinRain(elements.giftOverlay, 8);
    audio.setIntensity(0.92, 4200); audio.play("gift");
    await motionWait(3850);
    elements.giftOverlay.classList.remove("gift-celebrating");
    elements.giftOverlay.hidden = true; elements.giftOverlay.setAttribute("aria-hidden", "true");
  }
};

/* ---------- البداية ---------- */
const giftPhoto = document.querySelector("#giftPhoto");
if (giftPhoto && window.DREAM_ART) giftPhoto.src = window.DREAM_ART.olympus;
document.querySelectorAll("[data-wheel-icon]").forEach((el)=>{ el.innerHTML = gameSymbol(el.dataset.wheelIcon); });
document.querySelectorAll("[data-choice-icon]").forEach((el)=>{ el.innerHTML = gameSymbol(el.dataset.choiceIcon); });
screen = "home"; enteredRoomId = null; openGame = null;
if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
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
setRoomMusicDucked(false);
loadMusicTracks();
