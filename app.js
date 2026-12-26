"use strict";

const STORAGE_KEY = "yujian.sessions.v1";
const CIRCUMFERENCE = 2 * Math.PI * 130;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const patterns = {
  calm: {
    name: "舒缓",
    notation: "4–6",
    phases: [
      { name: "吸气", type: "inhale", seconds: 4 },
      { name: "呼气", type: "exhale", seconds: 6 },
    ],
  },
  balanced: {
    name: "平衡",
    notation: "4–4",
    phases: [
      { name: "吸气", type: "inhale", seconds: 4 },
      { name: "呼气", type: "exhale", seconds: 4 },
    ],
  },
  sleep: {
    name: "深眠",
    notation: "4–7–8",
    phases: [
      { name: "吸气", type: "inhale", seconds: 4 },
      { name: "屏息", type: "hold", seconds: 7 },
      { name: "呼气", type: "exhale", seconds: 8 },
    ],
  },
};

const state = {
  mode: "breath",
  pattern: "calm",
  duration: 4,
  remainingMs: 4 * 60 * 1000,
  elapsedMs: 0,
  status: "idle",
  lastFrame: 0,
  frameId: null,
  sound: "forest",
  soundEnabled: false,
  volume: 45,
};

const elements = {
  primary: document.querySelector("#primary-action"),
  primaryText: document.querySelector("#primary-action span"),
  secondary: document.querySelector("#secondary-action"),
  secondaryText: document.querySelector("#secondary-action span"),
  rhythmTitle: document.querySelector("#rhythm-title"),
  rhythmOptions: document.querySelector("#rhythm-options"),
  sceneLabel: document.querySelector("#scene-label"),
  phaseTitle: document.querySelector("#phase-title"),
  phaseSubtitle: document.querySelector("#phase-subtitle"),
  timer: document.querySelector("#session-timer"),
  sessionLabel: document.querySelector("#session-label"),
  breathVisual: document.querySelector("#breath-visual"),
  breathProgress: document.querySelector("#breath-progress"),
  orbitDot: document.querySelector("#orbit-dot"),
  durationMinus: document.querySelector("#duration-minus"),
  durationPlus: document.querySelector("#duration-plus"),
  sounds: document.querySelector("#sounds"),
  volume: document.querySelector("#volume"),
  historyButton: document.querySelector("#history-button"),
  historyDialog: document.querySelector("#history-dialog"),
  historyContent: document.querySelector("#history-content"),
  dialogClose: document.querySelector("#dialog-close"),
  toast: document.querySelector("#toast"),
};

let sessions = readSessions();
let toastTimer;
let soundHighlightTimer;

function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, totalSeconds);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatDuration(totalSeconds) {
  if (totalSeconds < 60) return `${totalSeconds} 秒`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds ? `${minutes} 分 ${seconds} 秒` : `${minutes} 分钟`;
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  toastTimer = window.setTimeout(() => elements.toast.classList.remove("is-visible"), 3400);
}

function readSessions() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((item) =>
      item && typeof item.date === "string" && Number.isFinite(item.seconds) &&
      item.seconds > 0 && (item.mode === "breath" || item.mode === "focus")
    ).slice(0, 30);
  } catch {
    return [];
  }
}

function writeSessions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  } catch {
    showToast("浏览器未能保存记录，本次练习仍可继续。");
  }
}

function saveSession(completed) {
  const seconds = completed ? state.duration * 60 : Math.round(state.elapsedMs / 1000);
  if (seconds < 1) return;

  sessions.unshift({
    id: Date.now(),
    date: new Date().toISOString(),
    mode: state.mode,
    pattern: state.pattern,
    seconds,
    completed,
  });
  sessions = sessions.slice(0, 30);
  writeSessions();
}

function setNavigation(active) {
  document.querySelectorAll("[data-nav]").forEach((button) => {
    const selected = button.dataset.nav === active;
    button.classList.toggle("is-active", selected);
    if (selected) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

function renderRhythmOptions() {
  const locked = state.status === "running" || state.status === "paused";

  if (state.mode === "breath") {
    elements.rhythmTitle.textContent = "选择呼吸节奏";
    elements.rhythmOptions.innerHTML = Object.entries(patterns).map(([key, pattern]) => `
      <button class="rhythm-option${state.pattern === key ? " is-selected" : ""}" type="button"
        data-pattern="${key}" aria-pressed="${state.pattern === key}" ${locked ? "disabled" : ""}>
        <span>${pattern.name}</span><span class="option-value">${pattern.notation}</span>
      </button>
    `).join("");
  } else {
    elements.rhythmTitle.textContent = "选择专注时长";
    elements.rhythmOptions.innerHTML = [15, 25, 45].map((minutes) => `
      <button class="rhythm-option${state.duration === minutes ? " is-selected" : ""}" type="button"
        data-duration="${minutes}" aria-pressed="${state.duration === minutes}" ${locked ? "disabled" : ""}>
        <span>${minutes}</span><span class="option-value">分钟</span>
      </button>
    `).join("");
  }
}

function renderControls() {
  const running = state.status === "running";
  const paused = state.status === "paused";
  const complete = state.status === "complete";
  const actionName = state.mode === "breath" ? "呼吸" : "专注";

  elements.primary.classList.toggle("is-running", running);
  elements.primaryText.textContent = running
    ? `暂停${actionName}`
    : paused
      ? `继续${actionName}`
      : complete
        ? "再来一次"
        : `开始${actionName}`;

  elements.secondary.disabled = running;
  elements.secondaryText.textContent = paused
    ? "结束练习"
    : state.mode === "breath" ? "25 分钟专注" : "返回呼吸练习";

  elements.sceneLabel.textContent = state.mode === "breath" ? "山间 · 清晨" : "此刻 · 专注";
  elements.sessionLabel.textContent = state.mode === "breath" ? "本次练习" : "本次专注";
  elements.durationMinus.disabled = running || paused;
  elements.durationPlus.disabled = running || paused;
  renderRhythmOptions();
}

function resetVisualCopy() {
  elements.breathProgress.style.strokeDashoffset = String(CIRCUMFERENCE / 2);
  elements.orbitDot.style.transform = "rotate(0deg)";
  elements.breathVisual.style.transform = "scale(0.92)";

  if (state.status === "complete") {
    elements.phaseTitle.textContent = "练习完成";
    elements.phaseSubtitle.textContent = "此刻，感觉如何？";
  } else if (state.mode === "focus") {
    elements.phaseTitle.textContent = "静下心来";
    elements.phaseSubtitle.textContent = "专注当下";
  } else {
    elements.phaseTitle.textContent = "跟随圆环";
    elements.phaseSubtitle.textContent = "轻轻呼吸";
  }
}

function updateTimer() {
  const seconds = Math.ceil(state.remainingMs / 1000);
  elements.timer.textContent = formatTime(seconds);
  elements.timer.dateTime = `PT${Math.floor(seconds / 60)}M${seconds % 60}S`;
}

function setMode(mode) {
  if (state.status === "running" || state.status === "paused") {
    cancelAnimationFrame(state.frameId);
    saveSession(false);
  }

  state.mode = mode;
  state.status = "idle";
  state.duration = mode === "focus" ? 25 : 4;
  state.remainingMs = state.duration * 60 * 1000;
  state.elapsedMs = 0;
  state.frameId = null;
  setNavigation(mode);
  renderControls();
  resetVisualCopy();
  updateTimer();
}

function resetCurrentSession() {
  cancelAnimationFrame(state.frameId);
  state.frameId = null;
  state.status = "idle";
  state.elapsedMs = 0;
  state.remainingMs = state.duration * 60 * 1000;
  renderControls();
  resetVisualCopy();
  updateTimer();
}

function startOrPause() {
  if (state.status === "running") {
    state.status = "paused";
    cancelAnimationFrame(state.frameId);
    state.frameId = null;
    elements.phaseTitle.textContent = "停一停";
    elements.phaseSubtitle.textContent = "准备好再继续";
    renderControls();
    return;
  }

  if (state.status === "idle" || state.status === "complete") {
    state.elapsedMs = 0;
    state.remainingMs = state.duration * 60 * 1000;
  }

  state.status = "running";
  state.lastFrame = performance.now();
  renderControls();
  state.frameId = requestAnimationFrame(tick);
}

function finishSession(completed) {
  cancelAnimationFrame(state.frameId);
  state.frameId = null;

  if (completed) {
    state.remainingMs = 0;
    state.elapsedMs = state.duration * 60 * 1000;
    state.status = "complete";
    saveSession(true);
    renderControls();
    resetVisualCopy();
    updateTimer();
    showToast(state.mode === "breath" ? "练习完成。这一刻，已好好留给自己。" : "专注完成。慢慢起身，喝口水吧。");
    return;
  }

  const elapsedSeconds = Math.round(state.elapsedMs / 1000);
  saveSession(false);
  resetCurrentSession();
  showToast(elapsedSeconds ? `已结束，留下了 ${formatDuration(elapsedSeconds)}。` : "已结束本次练习。");
}

function easeInOut(value) {
  return 0.5 - Math.cos(value * Math.PI) / 2;
}

function updateBreathingGuide() {
  if (state.mode === "focus") {
    const totalMs = state.duration * 60 * 1000;
    const progress = Math.min(1, state.elapsedMs / totalMs);
    elements.phaseTitle.textContent = "专注中";
    elements.phaseSubtitle.textContent = "不为其他事分心";
    elements.breathProgress.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - progress));
    elements.orbitDot.style.transform = `rotate(${progress * 360}deg)`;
    elements.breathVisual.style.transform = "scale(0.96)";
    return;
  }

  const { phases } = patterns[state.pattern];
  const cycleSeconds = phases.reduce((sum, phase) => sum + phase.seconds, 0);
  let phaseTime = (state.elapsedMs / 1000) % cycleSeconds;
  let phase = phases[0];

  for (const item of phases) {
    if (phaseTime < item.seconds) {
      phase = item;
      break;
    }
    phaseTime -= item.seconds;
  }

  const progress = Math.min(1, phaseTime / phase.seconds);
  const phaseRemaining = Math.max(1, Math.ceil(phase.seconds - phaseTime));
  elements.phaseTitle.textContent = phase.name;
  elements.phaseSubtitle.textContent = `${phaseRemaining} 秒`;
  elements.breathProgress.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - progress));
  elements.orbitDot.style.transform = `rotate(${progress * 360}deg)`;

  if (!reducedMotion.matches) {
    const eased = easeInOut(progress);
    const scale = phase.type === "inhale" ? 0.84 + eased * 0.16 : phase.type === "exhale" ? 1 - eased * 0.16 : 1;
    elements.breathVisual.style.transform = `scale(${scale})`;
  }
}

function tick(now) {
  if (state.status !== "running") return;

  const delta = Math.max(0, now - state.lastFrame);
  state.lastFrame = now;
  state.elapsedMs = Math.min(state.duration * 60 * 1000, state.elapsedMs + delta);
  state.remainingMs = Math.max(0, state.remainingMs - delta);
  updateTimer();
  updateBreathingGuide();

  if (state.remainingMs <= 0) {
    finishSession(true);
    return;
  }

  state.frameId = requestAnimationFrame(tick);
}

function adjustDuration(direction) {
  if (state.status === "running" || state.status === "paused") return;
  const step = state.mode === "focus" ? 5 : 1;
  const minimum = state.mode === "focus" ? 5 : 1;
  const maximum = state.mode === "focus" ? 60 : 12;
  state.duration = Math.min(maximum, Math.max(minimum, state.duration + direction * step));
  state.remainingMs = state.duration * 60 * 1000;
  state.elapsedMs = 0;
  state.status = "idle";
  renderControls();
  resetVisualCopy();
  updateTimer();
}

class Soundscape {
  constructor() {
    this.context = null;
    this.master = null;
    this.soundGain = null;
    this.filter = null;
    this.lfo = null;
    this.lfoDepth = null;
  }

  async initialize() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error("AudioContext is unavailable");
    if (this.context) {
      if (this.context.state === "suspended") await this.context.resume();
      return;
    }

    this.context = new AudioContextClass();
    const length = this.context.sampleRate * 4;
    const buffer = this.context.createBuffer(2, length, this.context.sampleRate);

    for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
      const data = buffer.getChannelData(channel);
      let previous = 0;
      for (let index = 0; index < length; index += 1) {
        const white = Math.random() * 2 - 1;
        previous = (previous + 0.025 * white) / 1.025;
        data[index] = previous * 3.2;
      }
    }

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    this.filter = this.context.createBiquadFilter();
    this.soundGain = this.context.createGain();
    this.master = this.context.createGain();
    this.lfo = this.context.createOscillator();
    this.lfoDepth = this.context.createGain();
    this.master.gain.value = 0;
    this.soundGain.gain.value = 0.2;
    this.lfo.frequency.value = 0.12;
    this.lfoDepth.gain.value = 0;

    source.connect(this.filter);
    this.filter.connect(this.soundGain);
    this.soundGain.connect(this.master);
    this.master.connect(this.context.destination);
    this.lfo.connect(this.lfoDepth);
    this.lfoDepth.connect(this.soundGain.gain);
    source.start();
    this.lfo.start();
    this.setScene(state.sound);
  }

  setScene(scene) {
    if (!this.context) return;
    const now = this.context.currentTime;
    const settings = {
      rain: { type: "lowpass", frequency: 2800, q: 0.3, gain: 0.34, lfo: 0.35, depth: 0.035 },
      forest: { type: "bandpass", frequency: 720, q: 0.35, gain: 0.6, lfo: 0.09, depth: 0.12 },
      waves: { type: "lowpass", frequency: 680, q: 0.5, gain: 0.9, lfo: 0.12, depth: 0.55 },
    }[scene];

    this.filter.type = settings.type;
    this.filter.frequency.setTargetAtTime(settings.frequency, now, 0.25);
    this.filter.Q.setTargetAtTime(settings.q, now, 0.25);
    this.soundGain.gain.setTargetAtTime(settings.gain, now, 0.25);
    this.lfo.frequency.setTargetAtTime(settings.lfo, now, 0.25);
    this.lfoDepth.gain.setTargetAtTime(settings.depth, now, 0.25);
  }

  setVolume(enabled) {
    if (!this.context || !this.master) return;
    const target = enabled ? (state.volume / 100) * 0.28 : 0;
    this.master.gain.setTargetAtTime(target, this.context.currentTime, 0.12);
  }
}

const soundscape = new Soundscape();

function renderSoundControls() {
  document.querySelectorAll("[data-sound]").forEach((button) => {
    const selected = button.dataset.sound === state.sound;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.querySelectorAll(".sound-toggle").forEach((button) => {
    button.classList.toggle("is-muted", !state.soundEnabled);
    button.setAttribute("aria-pressed", String(state.soundEnabled));
    button.setAttribute("aria-label", state.soundEnabled ? "关闭环境声" : "开启环境声");
  });
  elements.volume.style.setProperty("--volume", `${state.volume}%`);
}

async function toggleSound() {
  const nextEnabled = !state.soundEnabled;
  try {
    if (nextEnabled) await soundscape.initialize();
    state.soundEnabled = nextEnabled;
    soundscape.setScene(state.sound);
    soundscape.setVolume(state.soundEnabled);
    renderSoundControls();
  } catch {
    showToast("当前浏览器暂不支持环境声，试试最新版浏览器。");
  }
}

function renderHistory() {
  if (!sessions.length) {
    elements.historyContent.innerHTML = `
      <div class="history-empty">
        <svg class="empty-illustration" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="39" /><path d="M20 58h60M29 58a21 21 0 0 1 42 0M50 18v9M28 26l6 7M72 26l-6 7M18 43l10 2M82 43l-10 2M29 68c8 6 34 6 42 0M37 77c7 3 19 3 26 0" />
        </svg>
        <h3>还没有练习记录</h3>
        <p>完成一次呼吸或专注后，这里会留下你的足迹。</p>
        <button class="primary-button empty-start" id="empty-start" type="button">开始第一次练习</button>
      </div>
    `;
    document.querySelector("#empty-start").addEventListener("click", () => {
      elements.historyDialog.close();
      setMode("breath");
      elements.primary.focus({ preventScroll: true });
    });
    return;
  }

  const totalSeconds = sessions.reduce((sum, item) => sum + item.seconds, 0);
  const formatter = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" });
  const items = sessions.map((item) => {
    const title = item.mode === "focus" ? "专注计时" : `呼吸 · ${patterns[item.pattern]?.name || "自由"}`;
    const date = new Date(item.date);
    const validDate = Number.isNaN(date.getTime()) ? "日期待定" : formatter.format(date);
    return `
      <li class="history-item">
        <h3>${title}</h3>
        <span class="history-duration">${formatDuration(item.seconds)}</span>
        <time datetime="${item.date}">${validDate}</time>
        <span class="history-status">${item.completed ? "完整完成" : "提前结束"}</span>
      </li>
    `;
  }).join("");

  elements.historyContent.innerHTML = `
    <div class="history-summary">
      <span><strong>${sessions.length}</strong>次练习</span>
      <span><strong>${totalSeconds >= 60 ? Math.floor(totalSeconds / 60) : totalSeconds}</strong>${totalSeconds >= 60 ? "分钟" : "秒"}</span>
    </div>
    <ol class="history-list">${items}</ol>
    <button class="clear-history" id="clear-history" type="button">清空记录</button>
  `;
  document.querySelector("#clear-history").addEventListener("click", () => {
    sessions = [];
    writeSessions();
    renderHistory();
    showToast("练习记录已清空。");
  });
}

elements.primary.addEventListener("click", startOrPause);
elements.secondary.addEventListener("click", () => {
  if (state.status === "paused") finishSession(false);
  else setMode(state.mode === "breath" ? "focus" : "breath");
});
elements.durationMinus.addEventListener("click", () => adjustDuration(-1));
elements.durationPlus.addEventListener("click", () => adjustDuration(1));

elements.rhythmOptions.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button || state.status === "running" || state.status === "paused") return;
  if (button.dataset.pattern) state.pattern = button.dataset.pattern;
  if (button.dataset.duration) state.duration = Number(button.dataset.duration);
  resetCurrentSession();
});

document.querySelectorAll("[data-nav]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.nav === "sounds") {
      setNavigation("sounds");
      elements.sounds.scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "center" });
      elements.sounds.classList.add("is-highlighted");
      window.clearTimeout(soundHighlightTimer);
      soundHighlightTimer = window.setTimeout(() => elements.sounds.classList.remove("is-highlighted"), 1000);
      return;
    }
    setMode(button.dataset.nav);
  });
});

document.querySelectorAll("[data-sound]").forEach((button) => {
  button.addEventListener("click", async () => {
    state.sound = button.dataset.sound;
    state.soundEnabled = true;
    try {
      await soundscape.initialize();
      soundscape.setScene(state.sound);
      soundscape.setVolume(true);
      renderSoundControls();
    } catch {
      state.soundEnabled = false;
      renderSoundControls();
      showToast("当前浏览器暂不支持环境声，试试最新版浏览器。");
    }
  });
});

document.querySelectorAll(".sound-toggle").forEach((button) => button.addEventListener("click", toggleSound));
elements.volume.addEventListener("input", () => {
  state.volume = Number(elements.volume.value);
  soundscape.setVolume(state.soundEnabled);
  renderSoundControls();
});

elements.historyButton.addEventListener("click", () => {
  renderHistory();
  elements.historyDialog.showModal();
});
elements.dialogClose.addEventListener("click", () => elements.historyDialog.close());
elements.historyDialog.addEventListener("click", (event) => {
  if (event.target === elements.historyDialog) elements.historyDialog.close();
});

renderControls();
resetVisualCopy();
updateTimer();
renderSoundControls();
