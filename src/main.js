import { SynthAudio } from "./audio.js";
import { PulseDriftEngine } from "./engine.js";

const STORAGE_KEY = "pulse_drift_records_v1";

function loadRecords() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { bestScore: 0, bestWave: 0 };
    const parsed = JSON.parse(raw);
    return {
      bestScore: Number(parsed.bestScore) || 0,
      bestWave: Number(parsed.bestWave) || 0
    };
  } catch {
    return { bestScore: 0, bestWave: 0 };
  }
}

function saveRecords(records) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

const els = {
  canvas: document.getElementById("game-canvas"),
  hud: document.getElementById("hud"),
  hudScore: document.getElementById("hud-score"),
  hudCombo: document.getElementById("hud-combo"),
  hudWave: document.getElementById("hud-wave"),
  hudHpText: document.getElementById("hud-hp-text"),
  hudHpPips: document.getElementById("hud-hp-pips"),
  hudNovaPct: document.getElementById("hud-nova-pct"),
  hudNovaFill: document.getElementById("hud-nova-fill"),
  hudDashStatus: document.getElementById("hud-dash-status"),
  hudDashFill: document.getElementById("hud-dash-fill"),
  bossHud: document.getElementById("boss-hud"),
  bossName: document.getElementById("boss-name"),
  bossBarFill: document.getElementById("boss-bar-fill"),
  waveBanner: document.getElementById("wave-banner"),
  touchControls: document.getElementById("touch-controls"),
  touchDash: document.getElementById("touch-dash"),
  touchNova: document.getElementById("touch-nova"),
  overlayStart: document.getElementById("overlay-start"),
  overlayPause: document.getElementById("overlay-pause"),
  overlayGameover: document.getElementById("overlay-gameover"),
  startBestScore: document.getElementById("start-best-score"),
  startBestWave: document.getElementById("start-best-wave"),
  goScore: document.getElementById("go-score"),
  goWave: document.getElementById("go-wave"),
  goCombo: document.getElementById("go-combo"),
  goKills: document.getElementById("go-kills"),
  goRecord: document.getElementById("go-record"),
  btnPlay: document.getElementById("btn-play"),
  btnResume: document.getElementById("btn-resume"),
  btnRestartPause: document.getElementById("btn-restart-pause"),
  btnRetry: document.getElementById("btn-retry"),
  btnSound: document.getElementById("btn-sound"),
  btnPause: document.getElementById("btn-pause")
};

let records = loadRecords();
let bannerTimer = null;
let isTouchMode = "ontouchstart" in window || navigator.maxTouchPoints > 0;

function syncRecordLabels() {
  els.startBestScore.textContent = records.bestScore.toLocaleString();
  els.startBestWave.textContent = String(records.bestWave);
}
syncRecordLabels();

const audio = new SynthAudio();

function updateSoundBtn() {
  els.btnSound.textContent = audio.muted ? "🔇 Muted" : "🔊 Sound On";
}

function showWaveBanner(text) {
  els.waveBanner.textContent = text;
  els.waveBanner.classList.add("show");
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => {
    els.waveBanner.classList.remove("show");
  }, 1900);
}

const engine = new PulseDriftEngine(els.canvas, audio, {
  onWaveBanner: showWaveBanner,
  onToggleMute: () => {
    audio.toggleMute();
    updateSoundBtn();
  },
  onTouchDetected: () => {
    isTouchMode = true;
    if (engine.state === "playing") {
      els.touchControls.hidden = false;
    }
  },
  onStateChange: (state) => {
    els.overlayPause.hidden = state !== "paused";
    els.btnPause.textContent = state === "paused" ? "▶ Resume" : "⏸ Pause";
  },
  onHudUpdate: (h) => {
    els.hudScore.textContent = h.score.toLocaleString();
    els.hudCombo.textContent = `x${h.combo.toFixed(1)}`;
    els.hudWave.textContent = String(h.wave);
    els.hudHpText.textContent = `${h.hp} / ${h.maxHp}`;

    const pips = els.hudHpPips.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle("active", i < h.hp);
    }

    const novaRounded = Math.floor(h.nova);
    els.hudNovaPct.textContent = novaRounded >= 100 ? "READY!" : `${novaRounded}%`;
    els.hudNovaFill.style.width = `${novaRounded}%`;

    const dashPct = Math.round(h.dashPct * 100);
    els.hudDashStatus.textContent = dashPct >= 100 ? "READY" : `${dashPct}%`;
    els.hudDashFill.style.width = `${dashPct}%`;

    if (h.boss) {
      els.bossHud.hidden = false;
      els.bossName.textContent = h.boss.name;
      els.bossBarFill.style.width = `${Math.max(0, (h.boss.hp / h.boss.maxHp) * 100)}%`;
    } else {
      els.bossHud.hidden = true;
    }
  },
  onGameOver: (stats) => {
    els.hud.hidden = true;
    els.touchControls.hidden = true;
    els.btnPause.disabled = true;
    els.overlayGameover.hidden = false;

    els.goScore.textContent = stats.score.toLocaleString();
    els.goWave.textContent = String(stats.wave);
    els.goCombo.textContent = `x${stats.maxCombo.toFixed(1)}`;
    els.goKills.textContent = String(stats.dashKills);

    let isNewRecord = false;
    if (stats.score > records.bestScore) {
      records.bestScore = stats.score;
      isNewRecord = true;
    }
    if (stats.wave > records.bestWave) {
      records.bestWave = stats.wave;
    }
    saveRecords(records);
    syncRecordLabels();
    els.goRecord.hidden = !isNewRecord;
  }
});

function beginGame() {
  els.overlayStart.hidden = true;
  els.overlayPause.hidden = true;
  els.overlayGameover.hidden = true;
  els.hud.hidden = false;
  els.btnPause.disabled = false;
  els.btnPause.textContent = "⏸ Pause";
  els.touchControls.hidden = !isTouchMode;
  engine.start();
}

els.btnPlay.addEventListener("click", beginGame);
els.btnRetry.addEventListener("click", beginGame);
els.btnRestartPause.addEventListener("click", beginGame);
els.btnResume.addEventListener("click", () => engine.resume());

els.btnPause.addEventListener("click", () => {
  if (engine.state === "playing") engine.pause();
  else if (engine.state === "paused") engine.resume();
});

els.btnSound.addEventListener("click", () => {
  audio.unlock();
  audio.toggleMute();
  updateSoundBtn();
});

els.touchDash.addEventListener("touchstart", (e) => {
  e.preventDefault();
  engine.triggerDash();
});
els.touchDash.addEventListener("click", () => engine.triggerDash());

els.touchNova.addEventListener("touchstart", (e) => {
  e.preventDefault();
  engine.triggerNova();
});
els.touchNova.addEventListener("click", () => engine.triggerNova());
