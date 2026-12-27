(() => {
  'use strict';

  const DEFAULT_BASE = 'https://api.capy.ai/api/v1';
  const PHASES = ['Разбор', 'Сборка', 'Проверка', 'Выпуск'];
  const PHASE_CAPS = [6, 8, 4, 3];
  const CHAT_DELIVERY = {
    steer: {
      label: 'Мягко',
      helper: {
        working: 'Агент увидит правку на следующем шаге. Текущий шаг не прервётся.',
        waiting: 'Агент увидит правку, когда проснётся на следующем шаге.',
      },
    },
    interrupt: {
      label: 'Сразу',
      helper: {
        working: 'Текущий шаг прервётся, правка станет следующим вводом.',
        waiting: 'Агент ждёт события. «Сразу» разбудит его и передаст правку.',
      },
    },
  };
  const CHAT_REST_HELPER = 'Смена на паузе — сообщение запустит её сразу.';
  const CHAT_ARCHIVED_HELPER = 'Смена в архиве — сообщение не запустит её. Раз архивируй смену в Capy.';
  const THEMES = [
    { id: 'night', name: 'Ночь', color: '#12110f', colors: ['#12110f', '#e3a13b', '#efe9de'] },
    { id: 'sea', name: 'Море', color: '#0a111c', colors: ['#0a111c', '#4fb3d9', '#e6f1f7'] },
    { id: 'forest', name: 'Лес', color: '#0c130f', colors: ['#0c130f', '#9ccf6a', '#e8f0e4'] },
    { id: 'sunset', name: 'Закат', color: '#1a1018', colors: ['#1a1018', '#f08a6c', '#f6e8e2'] },
    { id: 'sakura', name: 'Сакура', color: '#1a1014', colors: ['#1a1014', '#e58aa8', '#f8e9ee'] },
  ];
  const STORAGE = {
    key: 'smena.apiKey',
    base: 'smena.baseUrl',
    run: 'smena.run.',
    theme: 'smena.theme',
    draft: 'smena.draft.',
  };
  const params = new URLSearchParams(window.location.search);
  const native = Boolean(window.__SMENA_NATIVE__);
  const desktop = Boolean(window.smenaDesktop);
  const keyStoreName = desktop ? 'защищённом хранилище Windows' : 'Keychain на этом iPhone';
  const keyStoreShort = desktop ? 'защищённое хранилище Windows' : 'Keychain';

  const state = {
    apiKey: '',
    baseUrl: DEFAULT_BASE,
    view: 'boot',
    threads: [],
    threadsLoading: false,
    threadsError: null,
    threadsLoadedAt: null,
    listScrollY: 0,
    autoOpened: false,
    selectedThreadId: null,
    detail: null,
    onboardingError: '',
    onboardingLoading: false,
    advancedOpen: false,
    theme: 'night',
    listQuery: '',
    listFilter: 'all',
    mockScenario: params.get('scenario') || '',
    openThreadId: params.get('open') || '',
    tickTimer: null,
    toastTimer: null,
    offline: !navigator.onLine,
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function storageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function storageSet(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Storage can be unavailable in private mode or a file:// WKWebView.
    }
  }

  function storageRemove(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage failures.
    }
  }

  function themeById(id) {
    return THEMES.find((theme) => theme.id === id) || THEMES[0];
  }

  function applyTheme(id) {
    const theme = themeById(id);
    if (theme.id === 'night') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = theme.id;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme.color);
    state.theme = theme.id;
  }

  function loadTheme() {
    return themeById(storageGet(STORAGE.theme) || 'night').id;
  }

  function saveTheme(id) {
    storageSet(STORAGE.theme, id);
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function isLocalHost(hostname) {
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
  }

  function validateBaseUrl(raw) {
    const value = String(raw || '').trim().replace(/\/+$/, '');
    if (!value) return { ok: true, value: DEFAULT_BASE };
    if (value.startsWith('/')) {
      if (value.startsWith('//')) return { ok: false, error: 'Адрес API должен начинаться с https://.' };
      return { ok: true, value };
    }
    let url;
    try {
      url = new URL(value);
    } catch {
      return { ok: false, error: 'Адрес API указан неверно.' };
    }
    if (url.protocol === 'https:') return { ok: true, value };
    if (url.protocol === 'http:' && isLocalHost(url.hostname)) return { ok: true, value };
    return { ok: false, error: 'Адрес API должен начинаться с https:// (http разрешён только для localhost).' };
  }

  function isSafeExternalUrl(value) {
    try {
      const url = new URL(String(value || ''), window.location.href);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function icon(name, className = '') {
    const paths = {
      back: '<path d="m15 18-6-6 6-6"/>',
      refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>',
      settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
      copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
      alert: '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
      offline: '<path d="M1 1l22 22"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><path d="M12 20h.01"/>',
      search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
      wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
      check: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
      send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
      chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
      paperclip: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
      terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
      clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
      chevron: '<path d="m9 18 6-6-6-6"/>',
      external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
      user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    };
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.terminal}</svg>`;
  }

  function routeGlyph(className = '') {
    return `<svg class="${className}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 12h18" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5" stroke-linecap="round"/><circle cx="4" cy="12" r="2" fill="currentColor"/><circle cx="9.3" cy="12" r="2" fill="currentColor"/><circle cx="14.6" cy="12" r="2" fill="currentColor"/><circle cx="20" cy="12" r="2" fill="var(--accent)"/></svg>`;
  }

  function plural(n, forms) {
    const abs = Math.abs(n) % 100;
    const last = abs % 10;
    if (abs > 10 && abs < 20) return forms[2];
    if (last > 1 && last < 5) return forms[1];
    if (last === 1) return forms[0];
    return forms[2];
  }

  function formatClock(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function formatDurationShort(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    if (s < 60) return 'меньше минуты';
    const minutes = Math.round(s / 60);
    if (minutes < 60) return `${minutes} мин`;
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m ? `${h} ч ${m} мин` : `${h} ч`;
  }

  function formatBytes(value) {
    const n = Number(value) || 0;
    if (n < 1024) return `${n} Б`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} КБ`;
    return `${(n / (1024 * 1024)).toFixed(1)} МБ`;
  }

  function formatRelative(ms, now = Date.now()) {
    if (!ms) return '—';
    const diff = Math.max(0, now - ms);
    const s = Math.floor(diff / 1000);
    if (s < 10) return 'только что';
    if (s < 60) return `${s} с назад`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} мин назад`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h} ч назад`;
    const d = Math.floor(h / 24);
    return `${d} дн назад`;
  }

  function formatTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatPercent(progress, done) {
    const p = Math.max(0, Math.min(1, progress));
    const value = Math.round(p * 100);
    if (done) return '100%';
    return `${Math.min(99, value)}%`;
  }

  function cleanToolText(text) {
    return String(text || '').replace(/\s+/g, ' ').trim();
  }

  function truncate(text, max) {
    const value = String(text || '');
    if (value.length <= max) return value;
    return `${value.slice(0, max - 1).trimEnd()}…`;
  }

  function normalizeText(value) {
    return String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function classifyTool(msg) {
    const tool = normalizeText(msg.tool);
    const text = normalizeText(msg.text);
    const hay = `${tool} ${text}`;

    const neutral = /(^|\b)(waiting|wait for|wait\b|ask user|needs? you|question for user|ждёт|ждет|ожидает)\b/.test(hay);
    if (neutral) return -1;

    const ship = /(^|\b)(git\s+(commit|push|tag)|gh\s+pr|pull request|create.*\bpr\b|open.*\bpr\b|merge|release|deploy|publish|ship)\b/.test(hay) ||
      /^(pr|pull_request|deploy|release|publish)$/.test(tool);
    if (ship) return 3;

    const verify = /(^|\b)(test|tests|pytest|vitest|jest|playwright|cypress|lint|typecheck|type-check|tsc|xcodebuild|gradle|cargo\s+(test|build|check)|go\s+test|npm\s+run|pnpm|bun\s+run|build|compile|verify|check|screenshot|curl)\b/.test(hay) ||
      /^(test|tests|lint|build|check|verify)$/.test(tool);
    if (verify) return 2;

    const build = /^(write|edit|apply_patch|create|delete|move|rename|patch)$/.test(tool) ||
      /(^|\b)(write|edit|create|implement|fix|refactor|install|add|remove|delete|rename|move|patch|mkdir|touch|cp|mv|rm|sed|tee)\b/.test(hay);
    if (build) return 1;

    return 0;
  }

  function toolIconName(msg) {
    const text = normalizeText(msg.text);
    if (/(^|\b)(ask user|needs? you|question for user)\b/.test(text)) return 'user';
    if (/(^|\b)(waiting|wait for|wait\b|ждёт|ждет|ожидает)\b/.test(text)) return 'clock';
    const phase = classifyTool(msg);
    if (phase === 3) return 'send';
    if (phase === 2) return 'check';
    if (phase === 1) return 'wrench';
    if (phase === 0) return 'search';
    return 'terminal';
  }

  function toolIcon(msg) {
    return icon(toolIconName(msg));
  }

  function readStoredRun(threadId) {
    try {
      const raw = storageGet(STORAGE.run + threadId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.startMs !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  }

  function writeStoredRun(threadId, run) {
    storageSet(STORAGE.run + threadId, JSON.stringify({ startMs: run.startMs, status: run.status }));
  }

  function computeRun(thread, messages, subagents, now, prevRun) {
    const sorted = messages.slice().sort((a, b) => {
      const ta = Date.parse(a.createdAt) || 0;
      const tb = Date.parse(b.createdAt) || 0;
      return ta - tb;
    });

    const lastUser = [...sorted].reverse().find((m) => m.source === 'user') || null;
    const lastUserMs = lastUser ? Date.parse(lastUser.createdAt) : NaN;
    const active = thread.status === 'working' || thread.status === 'waiting';
    const stored = readStoredRun(thread.id);

    let startMs = NaN;
    if (prevRun && prevRun.threadId === thread.id && prevRun.startMs) {
      startMs = prevRun.startMs;
    } else if (stored && stored.startMs) {
      startMs = stored.startMs;
    } else if (Number.isFinite(lastUserMs)) {
      startMs = lastUserMs;
    } else {
      startMs = Date.parse(thread.createdAt) || now;
    }

    if (active && stored && (stored.status === 'working' || stored.status === 'waiting') && Number.isFinite(lastUserMs)) {
      if (lastUserMs > startMs + 30 * 60 * 1000) {
        startMs = lastUserMs;
      }
    }
    if (!Number.isFinite(startMs)) startMs = now;
    if (startMs > now) startMs = now;

    const runMessages = sorted.filter((m) => (Date.parse(m.createdAt) || 0) >= startMs - 1000);
    const effectiveMessages = runMessages.length ? runMessages : sorted;

    let phase = 0;
    let phaseCount = 0;
    const reached = new Set([0]);
    let lastTool = null;
    let lastAssistant = null;
    let lastMessage = null;
    let toolCount = 0;
    let lastActivityMs = startMs;
    const tools = [];

    for (const msg of effectiveMessages) {
      const ts = Date.parse(msg.createdAt) || startMs;
      if (ts > lastActivityMs) lastActivityMs = ts;
      lastMessage = msg;

      if (msg.source === 'tool') {
        toolCount += 1;
        lastTool = msg;
        tools.push(msg);
        const p = classifyTool(msg);
        if (p < 0) continue;
        if (p > phase) {
          phase = p;
          phaseCount = 0;
          reached.add(p);
        } else if (p < phase) {
          if (phase >= 2 && p <= 1) {
            phase = p;
            phaseCount = 0;
            reached.add(p);
          } else if (phase === 3 && p === 2) {
            phase = 2;
            phaseCount = 0;
            reached.add(p);
          }
        }
        if (p === phase) phaseCount += 1;
      } else if (msg.source === 'assistant') {
        lastAssistant = msg;
      }
    }

    const isIdle = thread.status === 'idle' || thread.status === 'archived';
    const lastIsAssistant = Boolean(lastMessage && lastMessage.source === 'assistant');
    const done = isIdle && lastIsAssistant;
    if (done) {
      phase = 3;
      phaseCount = PHASE_CAPS[3];
      reached.add(3);
    }

    let within = Math.min(0.9, (phaseCount / PHASE_CAPS[phase]) * 0.9);
    if (done) {
      within = 1;
    } else if (phase === 3 && lastAssistant && (!lastTool || (Date.parse(lastAssistant.createdAt) || 0) >= (Date.parse(lastTool.createdAt) || 0))) {
      within = Math.max(within, 0.95);
    }

    let progress = done ? 1 : (phase + within) / 4;
    if (active && !done) progress = Math.max(0.02, progress);
    progress = Math.max(0, Math.min(1, progress));

    let endMs = now;
    if (!active) {
      const candidate = Date.parse(thread.lastActivityAt || thread.updatedAt || (lastMessage && lastMessage.createdAt) || '');
      endMs = Number.isFinite(candidate) ? Math.max(startMs, candidate) : now;
    }
    const elapsedSeconds = Math.max(0, (endMs - startMs) / 1000);

    let etaSeconds = null;
    let etaOverflow = false;
    if (thread.status === 'working' && progress >= 0.05 && !done) {
      const raw = (elapsedSeconds * (1 - progress)) / progress;
      if (raw > 12 * 3600) {
        etaOverflow = true;
      } else {
        etaSeconds = Math.max(30, raw);
      }
    }

    let statusKind = 'idle';
    let statusLabel = 'Закрыта';
    if (thread.status === 'working') {
      statusKind = 'working';
      statusLabel = 'В работе';
    } else if (thread.status === 'waiting') {
      statusKind = 'waiting';
      statusLabel = 'Ждёт';
    } else if (thread.status === 'failed') {
      statusKind = 'failed';
      statusLabel = 'Ошибка';
    } else if (thread.status === 'archived') {
      statusKind = 'archived';
      statusLabel = 'Архив';
    } else if (done) {
      statusKind = 'done';
      statusLabel = 'Готово';
    }

    let currentLabel = 'Сейчас';
    if (thread.status === 'waiting') currentLabel = 'Ждёт';
    else if (thread.status === 'failed') currentLabel = 'Ошибка';
    else if (isIdle) currentLabel = 'Итог';

    let currentText = 'Начинает работу';
    if (thread.status === 'failed') {
      currentText = lastAssistant ? truncate(cleanToolText(lastAssistant.text), 160) : (lastTool ? truncate(cleanToolText(lastTool.text), 160) : 'Смена завершилась с ошибкой');
    } else if (thread.status === 'waiting') {
      currentText = lastTool ? truncate(cleanToolText(lastTool.text), 160) : 'Ждёт внешнего события';
    } else if (done) {
      currentText = 'Смена закрыта';
    } else if (isIdle) {
      currentText = lastTool ? truncate(cleanToolText(lastTool.text), 160) : 'Смена закрыта';
    } else if (lastTool) {
      currentText = truncate(cleanToolText(lastTool.text), 160);
    }

    const recentTools = tools.slice(-6).reverse();
    const silenceSeconds = Math.max(0, (now - lastActivityMs) / 1000);

    const subagentCounts = { working: 0, waiting: 0, done: 0, failed: 0, idle: 0 };
    for (const sub of subagents) {
      const key = sub.status === 'idle' ? 'idle' : sub.status;
      if (Object.prototype.hasOwnProperty.call(subagentCounts, key)) subagentCounts[key] += 1;
    }

    const run = {
      threadId: thread.id,
      status: thread.status,
      active,
      startMs,
      endMs,
      elapsedSeconds,
      progress,
      phase,
      phaseCount,
      reached: Array.from(reached),
      done,
      etaSeconds,
      etaOverflow,
      statusKind,
      statusLabel,
      currentLabel,
      currentText,
      lastTool,
      lastAssistant,
      lastMessage,
      recentTools,
      toolCount,
      lastActivityMs,
      silenceSeconds,
      subagentCounts,
      needsYou: Boolean(thread.needsYou),
    };

    writeStoredRun(thread.id, run);
    return run;
  }

  function apiUrl(path) {
    const base = state.baseUrl.replace(/\/+$/, '');
    if (!state.mockScenario) return base + path;
    const separator = path.includes('?') ? '&' : '?';
    return `${base}${path}${separator}scenario=${encodeURIComponent(state.mockScenario)}`;
  }

  async function apiFetch(path, options = {}) {
    const { method = 'GET', body, signal, headers = {} } = options;
    const response = await fetch(apiUrl(path), {
      method,
      headers: {
        Authorization: `Bearer ${state.apiKey}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal,
      cache: 'no-store',
    });

    if (!response.ok) {
      let tag = '';
      try {
        const data = await response.json();
        tag = data && data._tag ? data._tag : '';
      } catch {
        // The body may be empty or not JSON.
      }
      const error = new Error(tag || `HTTP ${response.status}`);
      error.status = response.status;
      error.tag = tag;
      error.retryAfter = Number(response.headers.get('retry-after')) || null;
      throw error;
    }

    return response.json();
  }

  async function fetchProjects(signal) {
    return apiFetch('/projects', { signal });
  }

  async function fetchThreads(signal) {
    let direct = null;
    try {
      const page = await apiFetch('/threads?limit=100', { signal });
      direct = page.items || [];
      if (direct.length > 0) return direct;
    } catch (error) {
      if (![400, 404, 422].includes(error.status)) throw error;
    }

    const projects = await fetchProjects(signal);
    const items = [];
    for (const project of projects.items || []) {
      let cursor = null;
      let pages = 0;
      do {
        const query = `/threads?projectId=${encodeURIComponent(project.id)}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
        const page = await apiFetch(query, { signal });
        items.push(...(page.items || []));
        const next = page.cursor || null;
        if (!next || next === cursor) break;
        cursor = next;
        pages += 1;
      } while (pages < 5);
    }

    const seen = new Set();
    const unique = items.filter((thread) => {
      if (seen.has(thread.id)) return false;
      seen.add(thread.id);
      return true;
    });
    return unique.length ? unique : (direct || []);
  }

  async function fetchThread(id, signal) {
    return apiFetch(`/threads/${encodeURIComponent(id)}`, { signal });
  }

  async function fetchMessagesPage(id, after, signal) {
    const query = `/threads/${encodeURIComponent(id)}/messages?limit=200${after ? `&after=${encodeURIComponent(after)}` : ''}`;
    return apiFetch(query, { signal });
  }

  async function fetchAllMessages(id, signal) {
    const items = [];
    let cursor = null;
    let pages = 0;

    while (pages < 20) {
      const page = await fetchMessagesPage(id, cursor, signal);
      items.push(...(page.items || []));
      const next = page.cursor || null;
      if (!next || next === cursor) {
        cursor = next;
        break;
      }
      cursor = next;
      pages += 1;
    }

    return { items, cursor };
  }

  async function fetchMessagesForPoll(detail, signal) {
    try {
      return await fetchMessagesPage(detail.threadId, detail.cursor, signal);
    } catch (error) {
      if (error.status !== 400 || !detail.cursor) throw error;
      const all = await fetchAllMessages(detail.threadId, signal);
      return {
        items: all.items,
        cursor: all.cursor || (all.items.length ? all.items[all.items.length - 1].id : null),
        replace: true,
      };
    }
  }

  async function fetchSubagents(id, signal) {
    const items = [];
    let cursor = null;
    let pages = 0;

    do {
      const query = `/threads/${encodeURIComponent(id)}/subagents?limit=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`;
      const page = await apiFetch(query, { signal });
      items.push(...(page.items || []));
      const next = page.cursor || null;
      if (!next || next === cursor) break;
      cursor = next;
      pages += 1;
    } while (pages < 5);

    return items;
  }

  function loadStoredKey() {
    if (desktop) {
      return Promise.resolve(window.smenaDesktop.loadKey())
        .then((value) => value || '')
        .catch(() => '');
    }
    return new Promise((resolve) => {
      if (native) {
        let settled = false;
        window.__smenaKeyLoaded = (value) => {
          if (settled) return;
          settled = true;
          resolve(value || '');
        };
        try {
          window.webkit.messageHandlers.smena.postMessage({ action: 'loadKey' });
        } catch {
          settled = true;
          resolve('');
          return;
        }
        window.setTimeout(() => {
          if (settled) return;
          settled = true;
          resolve('');
        }, 1200);
      } else {
        resolve(storageGet(STORAGE.key) || '');
      }
    });
  }

  function saveStoredKey(value) {
    if (desktop) {
      return Promise.resolve(window.smenaDesktop.saveKey(value)).catch(() => {
        throw new Error('keychain');
      });
    }
    return new Promise((resolve, reject) => {
      if (native) {
        let settled = false;
        window.__smenaKeySaved = (ok) => {
          if (settled) return;
          settled = true;
          if (ok === false) reject(new Error('keychain'));
          else resolve();
        };
        try {
          window.webkit.messageHandlers.smena.postMessage({ action: 'saveKey', value });
        } catch {
          settled = true;
          reject(new Error('keychain'));
          return;
        }
        window.setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error('keychain'));
        }, 1200);
      } else {
        storageSet(STORAGE.key, value);
        resolve();
      }
    });
  }

  function clearStoredKey() {
    if (desktop) {
      try {
        window.smenaDesktop.clearKey();
      } catch {
        // The desktop bridge is optional; localStorage is cleared below.
      }
    }
    if (native) {
      try {
        window.webkit.messageHandlers.smena.postMessage({ action: 'clearKey' });
      } catch {
        // The native bridge is optional; localStorage is cleared below.
      }
    }
    storageRemove(STORAGE.key);
  }

  function loadBaseUrl() {
    const fromQuery = params.get('api');
    const candidate = fromQuery || storageGet(STORAGE.base) || DEFAULT_BASE;
    const checked = validateBaseUrl(candidate);
    return checked.ok ? checked.value : DEFAULT_BASE;
  }

  function saveBaseUrl(value) {
    storageSet(STORAGE.base, value);
  }

  function showToast(message) {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  function openExternal(url) {
    if (!isSafeExternalUrl(url)) return;
    if (desktop) {
      try {
        window.smenaDesktop.openExternal(url);
        return;
      } catch {
        // Fall through to window.open.
      }
    }
    if (native) {
      try {
        window.webkit.messageHandlers.smena.postMessage({ action: 'open', value: url });
        return;
      } catch {
        // Fall through to window.open.
      }
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  function copyText(value) {
    if (desktop) {
      try {
        window.smenaDesktop.copyText(value);
        showToast('ID скопирован');
        return;
      } catch {
        // Fall through to the web clipboard.
      }
    }
    if (native) {
      try {
        window.webkit.messageHandlers.smena.postMessage({ action: 'copy', value });
        showToast('ID скопирован');
        return;
      } catch {
        // Fall through to the web clipboard.
      }
    }
    const done = () => showToast('ID скопирован');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(value).then(done).catch(() => fallbackCopy(value, done));
    } else {
      fallbackCopy(value, done);
    }
  }

  function fallbackCopy(value, done) {
    const area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
      done();
    } catch {
      showToast('Не удалось скопировать');
    }
    document.body.removeChild(area);
  }

  function makeClientKey() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    return `smena-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
  }

  function chatErrorMessage(error) {
    if (error.status === 401) return 'Ключ больше не действует.';
    if (error.status === 403) return 'У ключа нет доступа к этому потоку.';
    if (error.status === 404) return 'Поток не найден.';
    if (error.status === 409) return 'Сообщение уже изменено. Обнови смену.';
    if (error.status === 429) {
      return error.retryAfter ? `Capy API просит подождать ${error.retryAfter} сек.` : 'Capy API просит подождать.';
    }
    return 'Не удалось отправить. Проверь связь и попробуй ещё раз.';
  }

  function chatAtRest(status) {
    return status === 'idle' || status === 'archived' || status === 'failed';
  }

  function chatDeliveryOptions(status) {
    if (chatAtRest(status)) return [];
    return ['steer', 'interrupt'];
  }

  function defaultChatDelivery(status) {
    if (chatAtRest(status)) return null;
    return status === 'waiting' ? 'interrupt' : 'steer';
  }

  function effectiveChatDelivery(detail) {
    const status = detail.thread ? detail.thread.status : 'idle';
    if (chatAtRest(status)) return null;
    const options = chatDeliveryOptions(status);
    if (detail.chatDelivery && options.includes(detail.chatDelivery)) return detail.chatDelivery;
    return defaultChatDelivery(status);
  }

  function chatDeliveryHelper(status, delivery) {
    if (status === 'archived') return CHAT_ARCHIVED_HELPER;
    if (chatAtRest(status)) return CHAT_REST_HELPER;
    const item = CHAT_DELIVERY[delivery] || CHAT_DELIVERY.steer;
    return item.helper[status] || item.helper.working;
  }

  function formatChatText(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    const escaped = escapeHtml(text);
    const parts = escaped.split(/```/);
    return parts.map((part, index) => {
      if (index % 2 === 1) {
        const cleaned = part.replace(/^[a-zA-Z0-9_+-]*\n/, '').replace(/\n$/, '');
        return `<pre class="chat-code">${cleaned}</pre>`;
      }
      return part
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" data-external="1" rel="noopener noreferrer">$1</a>')
        .replace(/\n/g, '<br>');
    }).join('');
  }

  function chatMessages(detail) {
    const sorted = detail.messages.slice().sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
    const byKey = new Map();
    for (const message of sorted) {
      if (message.source !== 'user' && message.source !== 'assistant') continue;
      const text = String(message.text || '').trim();
      const attachments = Array.isArray(message.attachments) ? message.attachments : [];
      if (!text && attachments.length === 0) continue;
      const key = message.clientKey ? `ck:${message.clientKey}` : `id:${message.id}`;
      const existing = byKey.get(key);
      if (!existing || (existing.pending && !message.pending)) byKey.set(key, message);
    }
    return Array.from(byKey.values()).sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
  }

  function renderChatMessage(message) {
    const role = message.source === 'user' ? 'user' : 'assistant';
    const label = message.authorName || (role === 'user' ? 'Ты' : 'Агент');
    const attachments = Array.isArray(message.attachments) && message.attachments.length
      ? `<div class="chat-attachments">${message.attachments.map((item) => {
          const name = item && item.file && item.file.name ? item.file.name : (item && item.title) || 'Файл';
          const size = item && item.file && item.file.sizeBytes ? ` · ${formatBytes(item.file.sizeBytes)}` : '';
          return `<span class="chat-attachment">${icon('file')}<span>${escapeHtml(name)}${escapeHtml(size)}</span></span>`;
        }).join('')}</div>`
      : '';
    const state = message.pending ? '<span class="chat-msg-state"> · отправляется…</span>' : '';
    return `
      <div class="chat-msg chat-msg-${role}${message.pending ? ' is-pending' : ''}">
        <div class="chat-bubble">${formatChatText(message.text)}${attachments}</div>
        <div class="chat-meta">${escapeHtml(label)} · ${escapeHtml(formatTime(message.createdAt))}${state}</div>
      </div>
    `;
  }

  function renderChatTyping() {
    return `<div class="chat-typing" aria-live="polite"><span class="typing-dots"><span></span><span></span><span></span></span><span>Агент работает</span></div>`;
  }

  function renderChatEmpty(typing) {
    return `
      <div class="chat-empty">
        ${icon('chat')}
        <div class="chat-empty-title">Пока тихо</div>
        <p class="chat-empty-text">Напиши агенту, что поправить или уточнить. Сообщение уйдёт в этот поток.</p>
      </div>
      ${typing ? renderChatTyping() : ''}
    `;
  }

  function isChatNearBottom(list) {
    if (!list) return true;
    return list.scrollHeight - list.scrollTop - list.clientHeight < 96;
  }

  function scrollChatToBottom(list) {
    if (!list) return;
    window.requestAnimationFrame(() => {
      list.scrollTop = list.scrollHeight;
    });
  }

  function autoGrowChatInput(input) {
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
  }

  function renderChatShell() {
    const root = $('#detail-chat');
    if (!root) return;
    root.innerHTML = `
      <div class="chat-panel">
        <div class="chat-head">
          <div class="chat-sub" id="chat-sub"></div>
          <div class="chat-head-actions">
            <button class="chat-stop" id="chat-stop" type="button" data-action="stop-chat" hidden>Стоп</button>
            <span class="chat-status-dot" id="chat-status-dot" aria-hidden="true"></span>
          </div>
        </div>
        <div class="chat-messages" id="chat-messages"></div>
        <div class="chat-composer">
          <div class="chat-error" id="chat-error" hidden></div>
          <div class="chat-pending" id="chat-pending" hidden></div>
          <div class="chat-delivery" id="chat-delivery" role="group" aria-label="Как доставить сообщение">
            <button class="delivery-chip" type="button" data-delivery="steer">Мягко</button>
            <button class="delivery-chip" type="button" data-delivery="interrupt">Сразу</button>
          </div>
          <div class="chat-helper" id="chat-helper"></div>
          <div class="chat-input-row">
            <button class="chat-attach" id="chat-attach" type="button" data-action="attach-file" aria-label="Прикрепить файл">${icon('paperclip')}</button>
            <textarea class="chat-input" id="chat-input" rows="1" placeholder="Что поправить?" enterkeyhint="send" autocomplete="off" autocapitalize="sentences"></textarea>
            <button class="chat-send" type="button" id="chat-send" data-action="send-chat" aria-label="Отправить сообщение">${icon('send')}</button>
          </div>
          <input class="chat-file-input" id="chat-file" type="file" multiple hidden>
        </div>
      </div>
    `;
    const input = $('#chat-input');
    if (input) {
      input.value = state.detail.chatDraft || '';
      autoGrowChatInput(input);
      input.addEventListener('input', () => {
        const detail = state.detail;
        if (!detail) return;
        detail.chatDraft = input.value;
        detail.chatError = null;
        if (input.value) storageSet(STORAGE.draft + detail.threadId, input.value);
        else storageRemove(STORAGE.draft + detail.threadId);
        autoGrowChatInput(input);
        updateChatControls();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          sendChatMessage();
        }
      });
    }
    const fileInput = $('#chat-file');
    if (fileInput) {
      fileInput.addEventListener('change', () => {
        const files = Array.from(fileInput.files || []);
        fileInput.value = '';
        addChatAttachments(files);
      });
    }
  }

  function updateChatControls() {
    const detail = state.detail;
    if (!detail) return;
    const input = $('#chat-input');
    const send = $('#chat-send');
    const attach = $('#chat-attach');
    const stop = $('#chat-stop');
    const errorEl = $('#chat-error');
    const helper = $('#chat-helper');
    const deliveryEl = $('#chat-delivery');
    const status = detail.thread ? detail.thread.status : 'idle';
    const archived = status === 'archived';
    const atRest = chatAtRest(status);
    const delivery = effectiveChatDelivery(detail);
    const attachments = detail.chatAttachments || [];
    if (input) input.disabled = archived;
    if (send) {
      send.disabled = Boolean(detail.chatSending) || archived || (!String(detail.chatDraft || '').trim() && attachments.length === 0);
      send.classList.toggle('is-sending', Boolean(detail.chatSending));
    }
    if (attach) attach.disabled = Boolean(detail.chatSending) || archived;
    if (stop) {
      const working = status === 'working';
      stop.hidden = !working;
      stop.disabled = Boolean(detail.chatStopping);
      stop.classList.toggle('is-armed', Boolean(detail.chatStopArmed));
      stop.textContent = detail.chatStopping ? 'Стоп…' : detail.chatStopArmed ? 'Точно?' : 'Стоп';
    }
    if (errorEl) {
      errorEl.hidden = !detail.chatError;
      errorEl.textContent = detail.chatError || '';
    }
    if (deliveryEl) deliveryEl.hidden = atRest;
    if (helper) {
      helper.textContent = detail.chatUploading
        ? 'Загружаю файлы…'
        : detail.chatSending
          ? 'Отправляю…'
          : chatDeliveryHelper(status, delivery);
    }
    $$('.delivery-chip').forEach((chip) => {
      const active = chip.dataset.delivery === delivery;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (input && input.value !== (detail.chatDraft || '')) {
      input.value = detail.chatDraft || '';
      autoGrowChatInput(input);
    }
    updateChatPending();
  }

  function updateChatPending() {
    const detail = state.detail;
    const el = $('#chat-pending');
    if (!detail || !el) return;
    const files = detail.chatAttachments || [];
    el.hidden = files.length === 0;
    if (!files.length) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = files.map((file, index) => `
      <div class="chat-pending-file">
        ${icon('file')}
        <span class="chat-pending-name">${escapeHtml(file.name || 'Файл')}</span>
        <span class="chat-pending-size">${escapeHtml(formatBytes(file.size || 0))}</span>
        <button class="chat-pending-remove" type="button" data-remove-attachment="${index}" aria-label="Убрать файл">${icon('x')}</button>
      </div>
    `).join('');
  }

  function addChatAttachments(fileList) {
    const detail = state.detail;
    if (!detail) return;
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const tooBig = files.find((file) => file.size > 250 * 1024 * 1024);
    if (tooBig) {
      detail.chatError = `Файл «${tooBig.name || 'без имени'}» больше 250 МБ.`;
      updateChat();
      return;
    }
    detail.chatError = null;
    detail.chatAttachments = (detail.chatAttachments || []).concat(files);
    updateChatControls();
  }

  function removeChatAttachment(index) {
    const detail = state.detail;
    if (!detail) return;
    detail.chatAttachments = (detail.chatAttachments || []).filter((_, i) => i !== index);
    updateChatControls();
  }

  async function uploadChatFiles(files) {
    const metas = files.map((file) => ({
      name: file.name || 'file',
      mediaType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
    }));
    const response = await apiFetch('/files', { method: 'POST', body: { files: metas } });
    const targets = Array.isArray(response.targets) ? response.targets : [];
    if (targets.length !== files.length) throw new Error('upload targets mismatch');
    for (let i = 0; i < files.length; i += 1) {
      const upload = await fetch(targets[i].url, {
        method: 'PUT',
        headers: { 'Content-Type': metas[i].mediaType },
        body: files[i],
      });
      if (!upload.ok) throw new Error(`upload failed ${upload.status}`);
    }
    return targets.map((target, i) => ({ fileId: target.fileId, name: metas[i].name }));
  }

  function stopChat() {
    const detail = state.detail;
    if (!detail || !detail.thread || detail.chatStopping) return;
    if (detail.thread.status !== 'working') return;
    if (!detail.chatStopArmed) {
      detail.chatStopArmed = true;
      updateChatControls();
      if (detail.chatStopTimer) window.clearTimeout(detail.chatStopTimer);
      detail.chatStopTimer = window.setTimeout(() => {
        if (state.detail === detail) {
          detail.chatStopArmed = false;
          updateChatControls();
        }
      }, 3000);
      return;
    }
    if (detail.chatStopTimer) {
      window.clearTimeout(detail.chatStopTimer);
      detail.chatStopTimer = null;
    }
    detail.chatStopArmed = false;
    detail.chatStopping = true;
    detail.chatError = null;
    updateChatControls();
    apiFetch(`/threads/${encodeURIComponent(detail.threadId)}/interrupt`, { method: 'POST' })
      .then(() => {
        if (state.detail !== detail) return;
        detail.chatStopping = false;
        if (detail.thread) {
          detail.thread.status = 'idle';
          detail.thread.lastActivityAt = new Date().toISOString();
          detail.thread.updatedAt = new Date().toISOString();
        }
        updateDetail();
        if (!detail.polling) pollDetail();
        showToast('Агент остановлен');
      })
      .catch((error) => {
        if (state.detail !== detail) return;
        detail.chatStopping = false;
        if (error.status === 401) {
          handleAuthError();
          return;
        }
        detail.chatError = chatErrorMessage(error);
        updateChat();
      });
  }

  function updateChat() {
    const detail = state.detail;
    const root = $('#detail-chat');
    if (!detail || !root) return;
    if (detail.tab !== 'chat') {
      detail.chatKey = '';
      return;
    }
    if (!$('#chat-messages')) renderChatShell();

    const run = detail.run;
    const sub = $('#chat-sub');
    if (sub && run) {
      const parts = [run.statusLabel, formatClock(run.elapsedSeconds)];
      if (run.needsYou) parts.push('нужен ответ');
      if (state.offline) parts.push('нет сети');
      sub.textContent = parts.join(' · ');
    }
    const dot = $('#chat-status-dot');
    if (dot && run) dot.className = `chat-status-dot ${run.statusKind}`;

    const list = $('#chat-messages');
    if (list) {
      const messages = chatMessages(detail);
      const typing = Boolean(detail.thread && detail.thread.status === 'working');
      const key = `${messages.map((m) => `${m.id}:${m.pending ? 'p' : ''}:${m.text.length}:${m.createdAt}`).join('|')}|${typing ? 'w' : ''}|${detail.thread ? detail.thread.status : ''}`;
      if (detail.chatKey !== key) {
        const nearBottom = isChatNearBottom(list);
        detail.chatKey = key;
        list.innerHTML = messages.length
          ? messages.map(renderChatMessage).join('') + (typing ? renderChatTyping() : '')
          : renderChatEmpty(typing);
        if (nearBottom || detail.chatForceScroll) {
          detail.chatForceScroll = false;
          scrollChatToBottom(list);
        }
      }
    }
    updateChatControls();
  }

  function setDetailTab(tab, options = {}) {
    if (desktop) return;
    const detail = state.detail;
    if (!detail || !detail.thread) return;
    const next = tab === 'chat' ? 'chat' : 'progress';
    if (detail.tab === next) return;
    detail.tab = next;
    detail.chatKey = '';
    detail.chatError = null;
    if (next === 'chat') detail.chatForceScroll = true;
    updateDetail();
    window.scrollTo(0, 0);
    if (next === 'chat' && options.focus) {
      window.setTimeout(() => {
        const input = $('#chat-input');
        if (input && detail.tab === 'chat') input.focus({ preventScroll: true });
      }, 80);
    }
  }

  function openChat(focus = true) {
    if (desktop) return;
    setDetailTab('chat', { focus });
  }

  function closeChat() {
    setDetailTab('progress');
  }

  async function sendChatMessage() {
    const detail = state.detail;
    if (!detail || !detail.thread || detail.chatSending) return;
    if (detail.thread.status === 'archived') return;
    const text = String(detail.chatDraft || '').trim();
    const files = (detail.chatAttachments || []).slice();
    if (!text && files.length === 0) return;
    const statusBefore = detail.thread.status;
    const delivery = effectiveChatDelivery(detail);
    const retry = detail.chatRetry;
    const clientKey = retry && retry.text === text && retry.delivery === delivery ? retry.clientKey : makeClientKey();
    const localAttachments = files.map((file, index) => ({
      file: {
        fileId: `local_${index}`,
        name: file.name || 'file',
        mediaType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      },
    }));
    const local = {
      id: `local_${clientKey}`,
      source: 'user',
      text,
      createdAt: new Date().toISOString(),
      clientKey,
      pending: true,
      delivery,
      ...(localAttachments.length ? { attachments: localAttachments } : {}),
    };
    detail.messages.push(local);
    detail.chatDraft = '';
    detail.chatAttachments = [];
    storageRemove(STORAGE.draft + detail.threadId);
    detail.chatSending = true;
    detail.chatUploading = files.length > 0;
    detail.chatError = null;
    detail.chatRetry = null;
    detail.chatForceScroll = true;
    const input = $('#chat-input');
    if (input) {
      input.value = '';
      autoGrowChatInput(input);
    }
    updateChat();

    try {
      let uploaded = [];
      if (files.length) {
        uploaded = await uploadChatFiles(files);
      }
      detail.chatUploading = false;
      const body = { text, clientKey };
      if (delivery) body.delivery = delivery;
      if (uploaded.length) body.files = uploaded;
      const receipt = await apiFetch(`/threads/${encodeURIComponent(detail.threadId)}/message`, {
        method: 'POST',
        body,
      });
      if (state.detail !== detail) return;
      local.id = receipt && receipt.id ? receipt.id : local.id;
      local.pending = false;
      local.sentAt = Date.now();
      detail.chatSending = false;
      detail.chatUploading = false;
      detail.chatError = null;
      detail.chatRetry = null;
      if (detail.thread) {
        detail.thread.status = 'working';
        detail.thread.lastActivityAt = new Date().toISOString();
        detail.thread.updatedAt = new Date().toISOString();
      }
      detail.chatForceScroll = true;
      updateDetail();
      if (!detail.polling) pollDetail();
      let toast = 'Отправлено агенту';
      if (delivery === 'interrupt') {
        toast = statusBefore === 'waiting' ? 'Агент разбужен — правка у него' : 'Агент перебит — правка у него';
      }
      showToast(toast);
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (state.detail !== detail) return;
      detail.messages = detail.messages.filter((m) => !(m.pending && m.clientKey === clientKey));
      detail.chatSending = false;
      detail.chatUploading = false;
      detail.chatRetry = { text, delivery, clientKey };
      if (!detail.chatDraft) detail.chatDraft = text;
      if (detail.chatDraft) storageSet(STORAGE.draft + detail.threadId, detail.chatDraft);
      if (files.length && !(detail.chatAttachments && detail.chatAttachments.length)) detail.chatAttachments = files;
      if (error.status === 401) {
        handleAuthError();
        return;
      }
      const uploadFailed = error && typeof error.message === 'string' && error.message.startsWith('upload');
      detail.chatError = uploadFailed ? 'Не удалось загрузить файл. Попробуй ещё раз.' : chatErrorMessage(error);
      updateChat();
      const inputEl = $('#chat-input');
      if (inputEl) {
        inputEl.value = detail.chatDraft;
        autoGrowChatInput(inputEl);
      }
    }
  }

  function updateViewportHeight() {
    const viewport = window.visualViewport;
    const height = viewport ? viewport.height : window.innerHeight;
    const top = viewport ? viewport.offsetTop : 0;
    document.documentElement.style.setProperty('--app-height', `${Math.round(height)}px`);
    document.documentElement.style.setProperty('--app-top', `${Math.round(top)}px`);
  }

  function setChatTabClass(active) {
    document.body.classList.toggle('is-chat-tab', Boolean(active));
  }

  function statusInfo(thread) {
    if (thread.status === 'working') return { dot: 'working', label: 'работает' };
    if (thread.status === 'waiting') return { dot: 'waiting', label: 'ждёт' };
    if (thread.status === 'failed') return { dot: 'failed', label: 'ошибка' };
    if (thread.status === 'archived') return { dot: 'idle', label: 'архив' };
    return { dot: 'idle', label: 'на паузе' };
  }

  function sortThreads(threads) {
    const priority = { working: 0, waiting: 1, failed: 2, idle: 3, archived: 4 };
    return threads.slice().sort((a, b) => {
      const pa = priority[a.status] == null ? 9 : priority[a.status];
      const pb = priority[b.status] == null ? 9 : priority[b.status];
      if (pa !== pb) return pa - pb;
      const ta = Date.parse(a.lastActivityAt || a.updatedAt || a.createdAt) || 0;
      const tb = Date.parse(b.lastActivityAt || b.updatedAt || b.createdAt) || 0;
      return tb - ta;
    });
  }

  function renderBoot() {
    $('#app').innerHTML = `<div class="boot"><div class="boot-mark">${routeGlyph()}<span>Смена</span></div><div class="spinner"></div></div>`;
  }

  function renderOnboarding(error = '') {
    setChatTabClass(false);
    state.view = 'onboarding';
    state.onboardingError = error;
    const baseValue = state.baseUrl && state.baseUrl !== DEFAULT_BASE ? state.baseUrl : '';
    const baseHidden = !state.advancedOpen && !baseValue;

    $('#app').innerHTML = `
      <section class="view onboarding" id="onboarding-view">
        <div class="onboarding-brand">${routeGlyph()}<span>Смена</span></div>
        <h1 class="onboarding-headline">Видно, чем занят агент</h1>
        <p class="onboarding-sub">Смена показывает этап, текущее действие и сколько уже идёт работа в потоке Capy.</p>

        <form id="onboarding-form" novalidate>
          <div class="field">
            <label class="field-label" for="api-key">Ключ Capy API</label>
            <div class="input-wrap">
              <input class="input is-mono" id="api-key" name="api-key" type="password" placeholder="capy_…" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="text">
              <button class="input-action" type="button" id="toggle-key" aria-label="Показать ключ">Показать</button>
            </div>
            <div class="helper">Ключ хранится в ${keyStoreName} и уходит только в Capy API.</div>
          </div>

          <div class="field" id="base-url-field" ${baseHidden ? 'hidden' : ''}>
            <label class="field-label" for="base-url">Адрес API</label>
            <input class="input is-mono" id="base-url" name="base-url" type="url" placeholder="${escapeHtml(DEFAULT_BASE)}" value="${escapeHtml(baseValue)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
            <div class="helper">Оставь пустым для стандартного адреса Capy.</div>
          </div>

          <div class="error-text" id="onboarding-error" ${error ? '' : 'hidden'}>${escapeHtml(error)}</div>

          <button class="button-primary" type="submit" id="onboarding-submit" style="margin-top:16px">Подключить</button>
        </form>

        <div class="onboarding-footer">
          <p><button class="link-button" type="button" data-action="open-api-settings">Открыть настройки API</button> и создай ключ. Его можно вставить сюда.</p>
          <p><button class="link-button" type="button" data-action="toggle-advanced">Другой адрес API</button></p>
        </div>
      </section>
    `;

    const form = $('#onboarding-form');
    const keyInput = $('#api-key');
    const baseInput = $('#base-url');
    const errorEl = $('#onboarding-error');
    const submit = $('#onboarding-submit');
    const toggleKey = $('#toggle-key');

    toggleKey.addEventListener('click', () => {
      const showing = keyInput.type === 'text';
      keyInput.type = showing ? 'password' : 'text';
      toggleKey.textContent = showing ? 'Показать' : 'Скрыть';
      toggleKey.setAttribute('aria-label', showing ? 'Показать ключ' : 'Скрыть ключ');
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (state.onboardingLoading) return;

      const key = keyInput.value.trim();
      const baseRaw = baseInput ? baseInput.value.trim() : '';
      const baseCheck = validateBaseUrl(baseRaw || DEFAULT_BASE);

      if (!key) {
        errorEl.textContent = 'Вставь ключ Capy API.';
        errorEl.hidden = false;
        keyInput.focus();
        return;
      }
      if (!baseCheck.ok) {
        errorEl.textContent = baseCheck.error;
        errorEl.hidden = false;
        return;
      }
      const base = baseCheck.value;

      state.onboardingLoading = true;
      errorEl.hidden = true;
      submit.disabled = true;
      submit.innerHTML = '<span class="spinner"></span><span>Проверяю ключ</span>';

      const previousKey = state.apiKey;
      const previousBase = state.baseUrl;
      state.apiKey = key;
      state.baseUrl = base;

      try {
        await fetchProjects();
        await saveStoredKey(key);
        saveBaseUrl(base);
        state.onboardingLoading = false;
        state.onboardingError = '';
        state.autoOpened = false;
        state.threads = [];
        state.threadsError = null;
        showList(true);
      } catch (err) {
        state.apiKey = previousKey;
        state.baseUrl = previousBase;
        state.onboardingLoading = false;
        submit.disabled = false;
        submit.textContent = 'Подключить';
        let message = 'Нет связи с Capy API. Проверь интернет и адрес API.';
        if (err && err.message === 'keychain') message = `Не удалось сохранить ключ в ${keyStoreShort}. Попробуй ещё раз.`;
        else if (err.status === 401) message = 'Ключ не подошёл. Проверь, что он скопирован целиком.';
        else if (err.status === 403) message = 'У ключа нет доступа к проектам организации.';
        else if (err.status === 429) message = 'Capy API просит подождать. Попробуй через несколько секунд.';
        errorEl.textContent = message;
        errorEl.hidden = false;
      }
    });
  }

  function renderList() {
    setChatTabClass(false);
    state.view = 'list';
    const scrollY = state.listScrollY || 0;

    let banner = '';
    if (state.threadsError) {
      banner = `<div class="banner is-error">${icon('alert')}<span>${escapeHtml(listErrorMessage(state.threadsError))}</span><button class="text-button" type="button" data-action="retry-list">Повторить</button></div>`;
    } else if (state.offline) {
      banner = `<div class="banner">${icon('offline')}<span>Нет сети. Показываю последние данные.</span></div>`;
    }

    $('#app').innerHTML = `
      <section class="view list-view" id="list-view">
        <header class="topbar">
          <div class="wordmark">${routeGlyph()}<span>Смена</span></div>
          <div class="topbar-actions">
            <button class="icon-button" type="button" data-action="refresh-list" aria-label="Обновить список">${icon('refresh')}</button>
            <button class="icon-button" type="button" data-action="settings" aria-label="Настройки">${icon('settings')}</button>
          </div>
        </header>
        <h1 class="page-title">Смены</h1>
        <p class="page-sub">Потоки Capy, за которыми стоит следить</p>
        ${banner}
        <div class="list-tools">
          <div class="search-wrap">
            ${icon('search')}
            <input class="search-input" id="list-search" type="search" placeholder="Поиск по сменам" value="${escapeHtml(state.listQuery)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
            <button class="search-clear" id="list-search-clear" type="button" data-action="clear-search" aria-label="Очистить поиск"${state.listQuery ? '' : ' hidden'}>${icon('x')}</button>
          </div>
          <div class="filter-chips" role="group" aria-label="Фильтр смен">
            <button class="filter-chip${state.listFilter === 'all' ? ' is-active' : ''}" type="button" data-list-filter="all">Все</button>
            <button class="filter-chip${state.listFilter === 'active' ? ' is-active' : ''}" type="button" data-list-filter="active">Активные</button>
            <button class="filter-chip${state.listFilter === 'waiting' ? ' is-active' : ''}" type="button" data-list-filter="waiting">Ждут</button>
            <button class="filter-chip${state.listFilter === 'needs' ? ' is-active' : ''}" type="button" data-list-filter="needs">Нужен ответ</button>
          </div>
        </div>
        <div id="list-content"></div>
      </section>
    `;

    const search = $('#list-search');
    if (search) {
      search.addEventListener('input', () => {
        state.listQuery = search.value;
        updateListContent();
      });
    }
    updateListContent();
    window.requestAnimationFrame(() => window.scrollTo(0, scrollY));
  }

  function listFilteredThreads() {
    const query = state.listQuery.trim().toLowerCase();
    return state.threads.filter((thread) => {
      if (state.listFilter === 'active' && !['working', 'waiting', 'failed'].includes(thread.status)) return false;
      if (state.listFilter === 'waiting' && thread.status !== 'waiting') return false;
      if (state.listFilter === 'needs' && !thread.needsYou) return false;
      if (!query) return true;
      const haystack = `${thread.title || ''} ${thread.status || ''} ${thread.id || ''}`.toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderListContentHtml() {
    if (state.threadsLoading && state.threads.length === 0) {
      return `<div class="empty-state"><div class="spinner" style="margin:0 auto 12px;color:var(--text-muted)"></div><div class="empty-text" style="margin:0">Загружаю смены</div></div>`;
    }
    if (state.threads.length === 0) {
      return `
        <div class="empty-state">
          <div class="empty-title">Пока нет смен</div>
          <p class="empty-text">Начни работу в Capy, и она появится здесь.</p>
          <button class="button-secondary" type="button" data-action="retry-list">Обновить</button>
        </div>
      `;
    }
    const filtered = listFilteredThreads();
    if (filtered.length === 0) {
      return `
        <div class="empty-state">
          <div class="empty-title">Ничего не найдено</div>
          <p class="empty-text">Попробуй другой запрос или сбрось фильтр.</p>
          <button class="button-secondary" type="button" data-action="reset-list-filters">Сбросить фильтры</button>
        </div>
      `;
    }
    const active = filtered.filter((t) => ['working', 'waiting', 'failed'].includes(t.status));
    const recent = filtered.filter((t) => !['working', 'waiting', 'failed'].includes(t.status));
    let content = '';
    if (active.length) {
      content += `<section class="list-group">
        <div class="list-section-label">Сейчас <span class="list-section-count">${active.length}</span></div>
        <div class="list-group-rows">${active.map(renderThreadRow).join('')}</div>
      </section>`;
    }
    if (recent.length) {
      content += `<section class="list-group">
        <div class="list-section-label">Недавние <span class="list-section-count">${recent.length}</span></div>
        <div class="list-group-rows">${recent.map(renderThreadRow).join('')}</div>
      </section>`;
    }
    return content;
  }

  function updateListContent() {
    const container = $('#list-content');
    if (!container) return;
    container.innerHTML = renderListContentHtml();
    $$('.filter-chip').forEach((chip) => {
      const active = chip.dataset.listFilter === state.listFilter;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const clear = $('#list-search-clear');
    if (clear) clear.hidden = !state.listQuery;
  }

  function renderThreadRow(thread) {
    const info = statusInfo(thread);
    const title = thread.title || 'Без названия';
    const when = thread.lastActivityAt || thread.updatedAt || thread.createdAt;
    const needs = thread.needsYou ? ' · нужен ответ' : '';
    return `
      <button class="thread-row" type="button" data-thread-id="${escapeHtml(thread.id)}">
        <span class="thread-dot ${info.dot}" aria-hidden="true"></span>
        <span>
          <span class="thread-title">${escapeHtml(title)}</span>
          <span class="thread-meta">${escapeHtml(info.label)}${needs} · ${escapeHtml(formatRelative(Date.parse(when)))}</span>
        </span>
        <span class="thread-right" aria-hidden="true">${icon('chevron')}</span>
      </button>
    `;
  }

  function listErrorMessage(error) {
    if (error.status === 401) return 'Ключ больше не действует';
    if (error.status === 403) return 'Нет доступа к проектам';
    if (error.status === 429) return 'Слишком много запросов. Попробуй чуть позже';
    return 'Не удалось загрузить смены';
  }

  function renderDetailSkeleton() {
    $('#app').innerHTML = `
      <section class="view detail-view" id="detail-view">
        <header class="topbar">
          <button class="icon-button" type="button" data-action="back" aria-label="Назад к сменам">${icon('back')}</button>
          <div class="topbar-title" id="detail-topbar-title">Смена</div>
          <div class="topbar-actions">
            <button class="icon-button" type="button" data-action="refresh-detail" aria-label="Обновить смену">${icon('refresh')}</button>
            <button class="icon-button" type="button" data-action="settings" aria-label="Настройки">${icon('settings')}</button>
          </div>
        </header>
        ${desktop ? `<div class="desktop-ticker" aria-hidden="true">
          <div class="ticker-row"><div class="ticker-track" id="ticker-track-a"></div></div>
          <div class="ticker-row"><div class="ticker-track ticker-track-reverse" id="ticker-track-b"></div></div>
        </div>` : ''}
        ${desktop ? '' : `<nav class="detail-tabs" role="tablist" aria-label="Разделы смены">
          <button class="detail-tab" type="button" role="tab" data-detail-tab="progress" aria-selected="true">Ход</button>
          <button class="detail-tab" type="button" role="tab" data-detail-tab="chat" aria-selected="false">Связь<span class="detail-tab-dot" id="chat-tab-dot" hidden></span></button>
        </nav>`}
        <div class="detail-progress" id="detail-progress">
        <div id="detail-banner"></div>
        <article class="hero-card" id="hero-card">
          <div class="hero-top">
            <div id="hero-status"></div>
            <div class="hero-updated" id="detail-updated"></div>
          </div>
          <h1 class="hero-title" id="hero-title"></h1>
          <div id="hero-needs"></div>
          <div class="hero-figures">
            <div class="figure">
              <div class="figure-label">Прошло</div>
              <div class="figure-value mono" id="hero-elapsed">00:00:00</div>
            </div>
            ${desktop ? `<div class="hero-gauge" id="hero-gauge" style="--p:0">
              <div class="hero-gauge-inner">
                <span class="hero-gauge-value mono" id="hero-gauge-value">0%</span>
                <span class="hero-gauge-label">оценка</span>
              </div>
            </div>` : ''}
            <div class="figure figure-right">
              <div class="figure-label">Осталось</div>
              <div class="figure-value figure-eta mono" id="hero-eta">—</div>
              <div class="figure-note" id="hero-eta-note"></div>
            </div>
          </div>
          <div class="route" id="hero-route">
            <div class="route-head">
              <div class="route-phase" id="hero-phase">Этап 1 из 4 · Разбор</div>
              <div class="route-percent-wrap">
                <span class="route-percent mono" id="hero-percent">0%</span>
                <span class="route-percent-note">оценка</span>
              </div>
            </div>
            <div class="route-track" id="route-track" style="--p:0">
              <div class="route-line"></div>
              <div class="route-fill"></div>
              <div class="route-marker"></div>
              <div class="station" data-i="0"><span class="station-dot"></span><span class="station-label">Разбор</span></div>
              <div class="station" data-i="1"><span class="station-dot"></span><span class="station-label">Сборка</span></div>
              <div class="station" data-i="2"><span class="station-dot"></span><span class="station-label">Проверка</span></div>
              <div class="station" data-i="3"><span class="station-dot"></span><span class="station-label">Выпуск</span></div>
              <div class="finish-tick" id="finish-tick"></div>
            </div>
          </div>
          ${desktop ? `<div class="phase-chips" id="phase-chips" aria-hidden="true">
            ${PHASES.map((name, i) => `<span class="phase-chip" data-phase="${i}"><span class="phase-chip-dot"></span><span class="phase-chip-name">${escapeHtml(name)}</span><span class="phase-chip-value" data-phase-value="${i}">0%</span></span>`).join('')}
          </div>` : ''}
          <div class="current-action">
            <span class="current-label" id="hero-current-label">Сейчас</span>
            <span class="current-text" id="hero-current-text">Начинает работу</span>
          </div>
        </article>

        <section class="card pulse-card">
          <div class="card-head">
            <h2 class="card-title">Пульс</h2>
            <span class="card-meta mono" id="pulse-count">0 действий</span>
          </div>
          ${desktop ? `<div class="activity-wave" id="activity-wave" aria-hidden="true">
            <svg class="activity-wave-svg" viewBox="0 0 280 46" preserveAspectRatio="none">
              <defs>
                <linearGradient id="waveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" class="wave-stop-top"/>
                  <stop offset="100%" class="wave-stop-bottom"/>
                </linearGradient>
                <linearGradient id="waveLine" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" class="wave-stop-start"/>
                  <stop offset="100%" class="wave-stop-end"/>
                </linearGradient>
              </defs>
              <path class="activity-wave-area" id="activity-wave-area" fill="url(#waveFill)" d=""/>
              <path class="activity-wave-line" id="activity-wave-line" fill="none" stroke="url(#waveLine)" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke" d=""/>
              <circle class="activity-wave-dot" id="activity-wave-dot" r="3" fill="var(--accent)"/>
            </svg>
          </div>` : ''}
          <div class="pulse-list" id="pulse-list"></div>
        </section>

        <section class="card" id="team-card" hidden>
          <div class="card-head">
            <h2 class="card-title">Команда</h2>
            <span class="card-meta mono" id="team-count"></span>
          </div>
          <div class="team-list" id="team-list"></div>
        </section>

        <section class="card" id="last-card" hidden>
          <div class="card-head">
            <h2 class="card-title">Последнее слово</h2>
            <span class="card-meta" id="last-time"></span>
          </div>
          <div class="last-text" id="last-text"></div>
          <button class="text-button" type="button" id="last-toggle" data-action="toggle-last" hidden>Показать полностью</button>
        </section>

        <div class="detail-footer" id="detail-footer"></div>
        </div>
        ${desktop ? '' : '<div class="detail-chat" id="detail-chat" hidden></div>'}
      </section>
    `;
  }

  function renderDetailError() {
    setChatTabClass(false);
    const detail = state.detail;
    if (detail) detail.tab = 'progress';
    const error = detail && detail.error;
    let title = 'Не удалось загрузить смену';
    let text = 'Проверь связь и попробуй ещё раз.';
    if (error && error.status === 401) {
      title = 'Ключ больше не действует';
      text = 'Введи новый ключ Capy API, чтобы продолжить.';
    } else if (error && error.status === 404) {
      title = 'Поток не найден';
      text = 'Возможно, он удалён или ключ не видит этот проект.';
    } else if (error && error.status === 429) {
      title = 'Capy API просит подождать';
      text = 'Попробуй обновить через несколько секунд.';
    }

    $('#app').innerHTML = `
      <section class="view detail-view">
        <header class="topbar">
          <button class="icon-button" type="button" data-action="back" aria-label="Назад к сменам">${icon('back')}</button>
          <div class="topbar-title">Смена</div>
          <div class="topbar-actions">
            <button class="icon-button" type="button" data-action="settings" aria-label="Настройки">${icon('settings')}</button>
          </div>
        </header>
        <div class="empty-state">
          <div class="empty-title">${escapeHtml(title)}</div>
          <p class="empty-text">${escapeHtml(text)}</p>
          ${error && error.status === 401
            ? `<button class="button-primary" type="button" data-action="sign-out">Ввести новый ключ</button>`
            : `<button class="button-secondary" type="button" data-action="retry-detail">Повторить</button>`}
        </div>
      </section>
    `;
  }

  function updateDetail() {
    const detail = state.detail;
    if (!detail) return;
    if (!detail.thread) {
      if (detail.error) renderDetailError();
      return;
    }

    const view = $('#detail-view');
    if (!view) {
      renderDetailSkeleton();
      updateDetail();
      return;
    }

    const now = Date.now();
    const thread = detail.thread;
    const run = computeRun(thread, detail.messages, detail.subagents, now, detail.run);
    detail.run = run;

    const tab = desktop ? 'progress' : (detail.tab === 'chat' ? 'chat' : 'progress');
    setChatTabClass(tab === 'chat');
    view.classList.toggle('is-chat', tab === 'chat');
    const progressEl = $('#detail-progress');
    if (progressEl) progressEl.hidden = tab === 'chat';
    const chatEl = $('#detail-chat');
    if (chatEl) chatEl.hidden = tab !== 'chat';
    const topbarTitle = $('#detail-topbar-title');
    if (topbarTitle) topbarTitle.textContent = tab === 'chat' ? 'Связь' : 'Смена';
    $$('.detail-tab', view).forEach((tabEl) => {
      const active = tabEl.dataset.detailTab === tab;
      tabEl.classList.toggle('is-active', active);
      tabEl.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    const chatTabDot = $('#chat-tab-dot');
    if (chatTabDot) chatTabDot.hidden = !run.needsYou;

    const banner = $('#detail-banner');
    if (banner) {
      if (detail.error) {
        banner.innerHTML = `<div class="banner is-error">${icon('alert')}<span>${escapeHtml(detailErrorMessage(detail.error))}</span><button class="text-button" type="button" data-action="refresh-detail">Повторить</button></div>`;
      } else if (state.offline) {
        banner.innerHTML = `<div class="banner">${icon('offline')}<span>Нет сети. Показываю последние данные.</span></div>`;
      } else {
        banner.innerHTML = '';
      }
    }

    const statusEl = $('#hero-status');
    if (statusEl) {
      statusEl.innerHTML = `<span class="status-pill status-${run.statusKind}"><span class="status-dot"></span>${escapeHtml(run.statusLabel)}</span>`;
    }

    const titleEl = $('#hero-title');
    if (titleEl) titleEl.textContent = thread.title || 'Без названия';

    const needsEl = $('#hero-needs');
    if (needsEl) {
      needsEl.innerHTML = run.needsYou
        ? `<div class="needs-banner">${icon('user')}<span>${desktop ? 'Агент ждёт ответа' : 'Нужен твой ответ'}</span>${desktop ? '' : '<button class="text-button" type="button" data-action="open-chat">Ответить</button>'}</div>`
        : '';
    }

    const elapsedEl = $('#hero-elapsed');
    if (elapsedEl) elapsedEl.textContent = formatClock(run.elapsedSeconds);

    const etaEl = $('#hero-eta');
    const etaNote = $('#hero-eta-note');
    if (etaEl && etaNote) {
      if (run.done) {
        etaEl.textContent = '0 мин';
        etaNote.textContent = 'смена закрыта';
      } else if (thread.status === 'failed') {
        etaEl.textContent = '—';
        etaNote.textContent = 'смена с ошибкой';
      } else if (thread.status === 'waiting') {
        etaEl.textContent = '—';
        etaNote.textContent = 'ждёт события';
      } else if (thread.status === 'working') {
        if (run.etaOverflow) {
          etaEl.textContent = '> 12 ч';
          etaNote.textContent = 'по темпу';
        } else if (run.etaSeconds != null) {
          etaEl.textContent = `≈ ${formatDurationShort(run.etaSeconds)}`;
          etaNote.textContent = 'по темпу';
        } else {
          etaEl.textContent = '—';
          etaNote.textContent = 'мало данных';
        }
      } else {
        etaEl.textContent = '—';
        etaNote.textContent = 'смена закрыта';
      }
    }

    const heroCard = $('#hero-card');
    if (heroCard) heroCard.className = `hero-card route-${run.statusKind}`;
    const routeEl = $('#hero-route');
    if (routeEl) routeEl.className = `route route-${run.statusKind}`;
    const track = $('#route-track');
    if (track) track.style.setProperty('--p', String(run.progress));

    const phaseEl = $('#hero-phase');
    if (phaseEl) {
      phaseEl.textContent = run.done ? 'Все этапы · Готово' : `Этап ${run.phase + 1} из 4 · ${PHASES[run.phase]}`;
    }

    const percentEl = $('#hero-percent');
    if (percentEl) percentEl.textContent = formatPercent(run.progress, run.done);

    const gauge = $('#hero-gauge');
    if (gauge) {
      gauge.style.setProperty('--p', String(run.progress));
      const gaugeValue = $('#hero-gauge-value');
      if (gaugeValue) gaugeValue.textContent = formatPercent(run.progress, run.done);
    }

    const phaseChips = $('#phase-chips');
    if (phaseChips) {
      $$('.phase-chip', phaseChips).forEach((chip) => {
        const i = Number(chip.dataset.phase);
        chip.classList.remove('is-done', 'is-current', 'is-upcoming');
        let pct = 0;
        if (run.done || i < run.phase) {
          pct = 100;
          chip.classList.add('is-done');
        } else if (i === run.phase) {
          pct = Math.max(8, Math.min(90, (run.phaseCount / PHASE_CAPS[i]) * 90));
          chip.classList.add('is-current');
        } else {
          chip.classList.add('is-upcoming');
        }
        const value = chip.querySelector('[data-phase-value]');
        if (value) value.textContent = `${Math.round(pct)}%`;
      });
    }

    const tickerKey = `${run.statusKind}:${run.phase}:${run.done}:${run.currentText}:${run.toolCount}:${run.lastTool ? run.lastTool.id : ''}:${run.etaSeconds == null ? '' : Math.round(run.etaSeconds / 60)}`;
    if (detail.lastTickerKey !== tickerKey) {
      detail.lastTickerKey = tickerKey;
      const tickerA = $('#ticker-track-a');
      const tickerB = $('#ticker-track-b');
      if (tickerA) {
        const items = [
          run.done ? 'СМЕНА ЗАВЕРШЕНА' : 'СМЕНА ИДЁТ',
          `ЭТАП ${run.phase + 1} ИЗ 4 · ${PHASES[run.phase]}`,
          `ПРОГРЕСС ${formatPercent(run.progress, run.done)}`,
          run.currentText ? `СЕЙЧАС ${run.currentText}` : '',
          run.etaSeconds != null ? `ОСТАЛОСЬ ≈ ${formatDurationShort(run.etaSeconds)}` : '',
        ].filter(Boolean);
        const line = items.map((item) => `<span class="ticker-item">${escapeHtml(item)}</span>`).join('<span class="ticker-sep">◆</span>');
        tickerA.innerHTML = line + line;
      }
      if (tickerB) {
        const tools = run.recentTools.slice(0, 6).map((tool) => cleanToolText(tool.text) || tool.tool || 'действие');
        const counts = run.subagentCounts;
        const team = [];
        if (counts.working) team.push(`${counts.working} работает`);
        if (counts.waiting) team.push(`${counts.waiting} ждёт`);
        if (counts.done) team.push(`${counts.done} готов`);
        if (counts.failed) team.push(`${counts.failed} с ошибкой`);
        const items = [...tools, ...(team.length ? [`КОМАНДА ${team.join(' · ')}`] : [])];
        if (!items.length) items.push('ПУЛЬС ПОКА ТИХИЙ');
        const line = items.map((item) => `<span class="ticker-item">${escapeHtml(item)}</span>`).join('<span class="ticker-sep">◆</span>');
        tickerB.innerHTML = line + line;
      }
    }

    $$('.station', view).forEach((station) => {
      const i = Number(station.dataset.i);
      station.classList.remove('is-done', 'is-current', 'is-skipped', 'is-upcoming');
      const reached = run.reached.includes(i);
      if (run.done || (i < run.phase && reached)) {
        station.classList.add('is-done');
      } else if (!run.done && i === run.phase) {
        station.classList.add('is-current');
      } else if ((run.done || i < run.phase) && !reached) {
        station.classList.add('is-skipped');
      } else {
        station.classList.add('is-upcoming');
      }
    });

    const finishTick = $('#finish-tick');
    if (finishTick) finishTick.classList.toggle('is-done', run.done);

    const currentLabel = $('#hero-current-label');
    if (currentLabel) currentLabel.textContent = run.currentLabel;
    const currentText = $('#hero-current-text');
    if (currentText) currentText.textContent = run.currentText;

    const updatedEl = $('#detail-updated');
    if (updatedEl) {
      updatedEl.textContent = detail.error ? 'нет связи' : `обновлено ${formatRelative(detail.lastUpdatedAt, now)}`;
    }

    const pulseCount = $('#pulse-count');
    if (pulseCount) pulseCount.textContent = `${run.toolCount} ${plural(run.toolCount, ['действие', 'действия', 'действий'])}`;

    const pulseKey = `${run.toolCount}:${run.lastTool ? run.lastTool.id : ''}`;
    const activityWave = $('#activity-wave');
    if (activityWave && detail.lastActivityKey !== pulseKey) {
      detail.lastActivityKey = pulseKey;
      const total = 28;
      const recent = Math.min(total, Math.max(4, run.recentTools.length * 3));
      const values = Array.from({ length: total }, (_, i) => {
        const wave = 0.32 + 0.38 * Math.abs(Math.sin((i + 1) * 0.85 + run.toolCount * 0.35));
        return Math.min(1, wave + (i >= total - recent ? 0.22 : 0));
      });
      const width = 280;
      const height = 46;
      const pad = 5;
      const points = values.map((value, i) => ({
        x: (i / (values.length - 1)) * width,
        y: height - pad - value * (height - pad * 2),
      }));
      let line = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
      for (let i = 1; i < points.length; i += 1) {
        const prev = points[i - 1];
        const cur = points[i];
        const cx = (prev.x + cur.x) / 2;
        line += ` C ${cx.toFixed(1)} ${prev.y.toFixed(1)}, ${cx.toFixed(1)} ${cur.y.toFixed(1)}, ${cur.x.toFixed(1)} ${cur.y.toFixed(1)}`;
      }
      const area = `${line} L ${width} ${height} L 0 ${height} Z`;
      const lineEl = $('#activity-wave-line');
      const areaEl = $('#activity-wave-area');
      const dotEl = $('#activity-wave-dot');
      if (lineEl) lineEl.setAttribute('d', line);
      if (areaEl) areaEl.setAttribute('d', area);
      if (dotEl) {
        const last = points[points.length - 1];
        dotEl.setAttribute('cx', last.x.toFixed(1));
        dotEl.setAttribute('cy', last.y.toFixed(1));
      }
    }
    if (detail.lastPulseKey !== pulseKey) {
      detail.lastPulseKey = pulseKey;
      const pulseList = $('#pulse-list');
      if (pulseList) {
        if (run.recentTools.length === 0) {
          pulseList.innerHTML = `<div class="empty-line">Пока тихо. Первое действие появится здесь.</div>`;
        } else {
          pulseList.innerHTML = run.recentTools.map((tool, index) => `
            <div class="pulse-row ${index === 0 ? 'is-new' : ''}">
              <span class="pulse-time">${escapeHtml(formatTime(tool.createdAt))}</span>
              <span class="pulse-icon">${toolIcon(tool)}</span>
              <span class="pulse-text">${escapeHtml(cleanToolText(tool.text) || tool.tool || 'Действие')}</span>
            </div>
          `).join('');
        }
      }
    }

    const teamCard = $('#team-card');
    const teamKey = detail.subagents.map((s) => `${s.id}:${s.status}:${s.updatedAt}`).join('|');
    if (teamCard && detail.lastTeamKey !== teamKey) {
      detail.lastTeamKey = teamKey;
      if (detail.subagents.length === 0) {
        teamCard.hidden = true;
      } else {
        teamCard.hidden = false;
        const counts = run.subagentCounts;
        const parts = [];
        if (counts.working) parts.push(`${counts.working} ${plural(counts.working, ['работает', 'работают', 'работают'])}`);
        if (counts.waiting) parts.push(`${counts.waiting} ${plural(counts.waiting, ['ждёт', 'ждут', 'ждут'])}`);
        if (counts.failed) parts.push(`${counts.failed} ${plural(counts.failed, ['с ошибкой', 'с ошибкой', 'с ошибкой'])}`);
        if (counts.done) parts.push(`${counts.done} ${plural(counts.done, ['готов', 'готовы', 'готовы'])}`);
        if (parts.length === 0) parts.push(`${detail.subagents.length} ${plural(detail.subagents.length, ['агент', 'агента', 'агентов'])}`);
        const teamCount = $('#team-count');
        if (teamCount) teamCount.textContent = parts.join(' · ');

        const order = { working: 0, waiting: 1, failed: 2, idle: 3, done: 4 };
        const sortedSubs = detail.subagents.slice().sort((a, b) => {
          const oa = order[a.status] == null ? 9 : order[a.status];
          const ob = order[b.status] == null ? 9 : order[b.status];
          if (oa !== ob) return oa - ob;
          return (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0);
        });
        const teamList = $('#team-list');
        if (teamList) {
          teamList.innerHTML = sortedSubs.map((sub) => {
            const status = sub.status === 'idle' ? 'idle' : sub.status;
            const label = sub.status === 'working' ? 'работает' : sub.status === 'waiting' ? 'ждёт' : sub.status === 'done' ? 'готов' : sub.status === 'failed' ? 'ошибка' : 'на паузе';
            const start = Date.parse(sub.createdAt) || now;
            const end = sub.status === 'working' || sub.status === 'waiting' ? now : (Date.parse(sub.lastActivityAt || sub.updatedAt) || now);
            const duration = formatDurationShort(Math.max(0, (end - start) / 1000));
            const title = sub.title || `Субагент ${sub.subagentPath || sub.taskPath || ''}`.trim();
            return `
              <div class="team-row">
                <span class="team-dot ${status}" aria-hidden="true"></span>
                <span class="team-title">${escapeHtml(title)}</span>
                <span class="team-meta">${escapeHtml(label)} · ${escapeHtml(duration)}</span>
              </div>
            `;
          }).join('');
        }
      }
    }

    const lastCard = $('#last-card');
    const last = run.lastAssistant;
    if (lastCard) {
      if (!last) {
        lastCard.hidden = true;
      } else {
        lastCard.hidden = false;
        if (detail.lastAssistantId !== last.id) {
          detail.lastAssistantId = last.id;
          detail.lastAssistantExpanded = false;
        }
        const lastTime = $('#last-time');
        if (lastTime) lastTime.textContent = formatTime(last.createdAt);
        const lastText = $('#last-text');
        const lastToggle = $('#last-toggle');
        const text = String(last.text || '').trim();
        const long = text.length > 360 || text.split('\n').length > 7;
        if (lastText) {
          lastText.textContent = text;
          lastText.classList.toggle('is-expanded', Boolean(detail.lastAssistantExpanded));
        }
        if (lastToggle) {
          lastToggle.hidden = !long;
          lastToggle.textContent = detail.lastAssistantExpanded ? 'Свернуть' : 'Показать полностью';
        }
      }
    }

    const footer = $('#detail-footer');
    if (footer) {
      footer.innerHTML = `
        ${desktop ? '' : `<button class="chat-cta" type="button" data-action="open-chat">${icon('chat')}<span>Написать агенту</span></button>`}
        <div class="thread-id">
          <span>ID потока · ${escapeHtml(thread.id)}</span>
          <button type="button" data-action="copy-thread-id" aria-label="Скопировать ID потока">${icon('copy')}</button>
        </div>
      `;
    }

    updateChat();
  }

  function detailErrorMessage(error) {
    if (error.status === 401) return 'Ключ больше не действует';
    if (error.status === 404) return 'Поток не найден';
    if (error.status === 429) return 'Capy API просит подождать';
    return 'Нет связи с Capy API. Показываю последние данные.';
  }

  function newDetail(threadId) {
    return {
      threadId,
      thread: null,
      messages: [],
      cursor: null,
      subagents: [],
      loading: true,
      error: null,
      lastUpdatedAt: null,
      run: null,
      pollTimer: null,
      polling: false,
      nextDelay: 2500,
      abort: null,
      lastPulseKey: '',
      lastTeamKey: '',
      lastAssistantId: null,
      lastAssistantExpanded: false,
      tab: 'progress',
      chatDraft: storageGet(STORAGE.draft + threadId) || '',
      chatAttachments: [],
      chatDelivery: null,
      chatSending: false,
      chatUploading: false,
      chatError: null,
      chatRetry: null,
      chatKey: '',
      chatForceScroll: false,
      chatStopArmed: false,
      chatStopping: false,
      chatStopTimer: null,
    };
  }

  function stopDetailTimers() {
    const detail = state.detail;
    if (!detail) return;
    if (detail.pollTimer) {
      window.clearTimeout(detail.pollTimer);
      detail.pollTimer = null;
    }
    if (detail.chatStopTimer) {
      window.clearTimeout(detail.chatStopTimer);
      detail.chatStopTimer = null;
    }
    if (detail.abort) {
      try {
        detail.abort.abort();
      } catch {
        // Ignore abort failures.
      }
      detail.abort = null;
    }
  }

  function computePollDelay(status, restChange = false) {
    if (restChange) return 800;
    if (status === 'working') return 2500;
    if (status === 'waiting') return 4000;
    if (status === 'idle' || status === 'failed' || status === 'archived') return 10000;
    return 2500;
  }

  function schedulePoll() {
    const detail = state.detail;
    if (!detail || state.view !== 'detail') return;
    if (detail.pollTimer) window.clearTimeout(detail.pollTimer);
    const delay = document.hidden ? Math.max(15000, detail.nextDelay) : detail.nextDelay;
    detail.pollTimer = window.setTimeout(() => {
      if (state.view === 'detail' && state.detail === detail) pollDetail();
    }, delay);
  }

  async function loadDetailInitial(id) {
    const detail = state.detail;
    if (!detail || detail.threadId !== id) return;

    detail.loading = true;
    detail.error = null;
    updateDetail();

    const controller = new AbortController();
    detail.abort = controller;

    try {
      const [thread, messages, subagents] = await Promise.all([
        fetchThread(id, controller.signal),
        fetchAllMessages(id, controller.signal),
        fetchSubagents(id, controller.signal),
      ]);
      if (state.detail !== detail || state.selectedThreadId !== id) return;

      detail.thread = thread;
      detail.messages = messages.items.slice().sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
      detail.cursor = messages.cursor || (detail.messages.length ? detail.messages[detail.messages.length - 1].id : null);
      detail.subagents = subagents;
      detail.loading = false;
      detail.error = null;
      detail.lastUpdatedAt = Date.now();
      detail.nextDelay = computePollDelay(thread.status);
      updateDetail();
      schedulePoll();
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (state.detail !== detail || state.selectedThreadId !== id) return;
      detail.loading = false;
      if (error.status === 401) {
        handleAuthError();
        return;
      }
      detail.error = error;
      updateDetail();
    }
  }

  async function pollDetail() {
    const detail = state.detail;
    if (!detail || detail.polling || state.view !== 'detail') return;
    if (!detail.thread) {
      if (!detail.loading) loadDetailInitial(detail.threadId);
      return;
    }

    detail.polling = true;
    const controller = new AbortController();
    detail.abort = controller;
    const previousStatus = detail.thread.status;

    try {
      const messagesPromise = fetchMessagesForPoll(detail, controller.signal);
      const [thread, page, subagents] = await Promise.all([
        fetchThread(detail.threadId, controller.signal),
        messagesPromise,
        fetchSubagents(detail.threadId, controller.signal),
      ]);
      if (state.detail !== detail || state.view !== 'detail') return;

      detail.thread = thread;
      detail.subagents = subagents;
      detail.error = null;
      detail.lastUpdatedAt = Date.now();

      if (page.replace) {
        detail.messages = (page.items || []).slice().sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
      } else if (page.items && page.items.length) {
        const known = new Set(detail.messages.map((m) => m.id));
        for (const item of page.items) {
          if (!known.has(item.id)) {
            detail.messages.push(item);
            known.add(item.id);
          }
        }
        detail.messages.sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
      }
      if (page.cursor) detail.cursor = page.cursor;
      else if (page.items && page.items.length) detail.cursor = page.items[page.items.length - 1].id;

      const restChange = previousStatus !== thread.status && ['idle', 'failed', 'archived'].includes(thread.status);
      detail.nextDelay = computePollDelay(thread.status, restChange);
      updateDetail();
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      if (state.detail !== detail || state.view !== 'detail') return;
      if (error.status === 401) {
        handleAuthError();
        return;
      }
      detail.error = error;
      detail.nextDelay = error.retryAfter ? error.retryAfter * 1000 : Math.min(15000, Math.max(3000, detail.nextDelay * 1.5));
      updateDetail();
    } finally {
      detail.polling = false;
      if (state.detail === detail && state.view === 'detail') schedulePoll();
    }
  }

  function openThread(id) {
    if (!id) return;
    if (state.view === 'list') state.listScrollY = window.scrollY;
    stopDetailTimers();
    state.view = 'detail';
    state.selectedThreadId = id;
    state.detail = newDetail(id);
    renderDetailSkeleton();
    updateDetail();
    window.scrollTo(0, 0);
    loadDetailInitial(id);
  }

  function goBack() {
    stopDetailTimers();
    state.view = 'list';
    state.selectedThreadId = null;
    state.detail = null;
    renderList();
    refreshList(false);
  }

  function handleAuthError() {
    stopDetailTimers();
    clearStoredKey();
    state.apiKey = '';
    state.detail = null;
    state.selectedThreadId = null;
    state.threads = [];
    state.threadsError = null;
    state.threadsLoading = false;
    state.onboardingLoading = false;
    renderOnboarding('Ключ больше не действует. Введи новый ключ Capy API.');
  }

  async function refreshList(autoOpen = false) {
    if (state.threadsLoading) return;
    state.threadsLoading = true;
    state.threadsError = null;
    if (state.view === 'list') renderList();

    try {
      const threads = await fetchThreads();
      state.threads = sortThreads(threads);
      state.threadsLoadedAt = Date.now();
      state.threadsLoading = false;
      state.threadsError = null;

      if (state.view === 'list') renderList();

      if (!state.autoOpened && state.openThreadId) {
        state.autoOpened = true;
        openThread(state.openThreadId);
      } else if (autoOpen && !state.autoOpened) {
        state.autoOpened = true;
        const active = state.threads.filter((t) => ['working', 'waiting', 'failed'].includes(t.status));
        if (active.length) {
          openThread(active[0].id);
        }
      }
    } catch (error) {
      state.threadsLoading = false;
      if (error.status === 401) {
        handleAuthError();
        return;
      }
      state.threadsError = error;
      if (state.view === 'list') renderList();
    }
  }

  function showList(autoOpen = false) {
    stopDetailTimers();
    state.view = 'list';
    state.selectedThreadId = null;
    state.detail = null;
    state.listScrollY = 0;
    renderList();
    refreshList(autoOpen);
  }

  function openSettings() {
    const overlay = $('#overlay-root');
    if (!overlay) return;
    overlay.innerHTML = `
      <div class="sheet-backdrop" id="settings-backdrop">
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
          <div class="sheet-handle"></div>
          <h2 class="sheet-title" id="settings-title">Настройки</h2>

          <div class="sheet-row">
            <span class="sheet-label">Ключ Capy API</span>
            <span class="sheet-value">${state.apiKey ? 'capy_••••••••' : '—'}</span>
          </div>
          <div class="sheet-row">
            <span class="sheet-label">Адрес API</span>
            <span class="sheet-value">${escapeHtml(state.baseUrl)}</span>
          </div>

          <div class="theme-section">
            <div class="field-label">Тема</div>
            <div class="theme-grid" role="radiogroup" aria-label="Тема оформления">
              ${THEMES.map((theme) => `
                <button class="theme-card${theme.id === state.theme ? ' is-active' : ''}" type="button" role="radio" aria-checked="${theme.id === state.theme}" data-theme-id="${theme.id}">
                  <span class="theme-swatch" style="--sw-bg:${theme.colors[0]};--sw-accent:${theme.colors[1]};--sw-text:${theme.colors[2]}"><span></span><span></span><span></span></span>
                  <span class="theme-name">${escapeHtml(theme.name)}</span>
                </button>
              `).join('')}
            </div>
          </div>

          <div class="field" style="margin-top:16px">
            <label class="field-label" for="settings-base">Изменить адрес API</label>
            <input class="input is-mono" id="settings-base" type="url" value="${escapeHtml(state.baseUrl)}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
            <div class="helper">Стандартный адрес: ${escapeHtml(DEFAULT_BASE)}</div>
          </div>

          <div class="sheet-error" id="settings-error" hidden></div>
          <div class="sheet-note" id="settings-check-result" hidden></div>

          <div class="sheet-actions">
            <button class="button-primary" type="button" data-action="settings-save-base">Сохранить адрес</button>
            <button class="button-secondary" type="button" data-action="settings-check">Проверить связь</button>
            <button class="button-secondary" type="button" data-action="open-api-settings">Открыть настройки API</button>
            <button class="button-secondary" type="button" data-action="sign-out">Сменить ключ</button>
            ${desktop ? '<button class="button-secondary" type="button" data-action="desktop-display-menu">Экран и окно</button>' : ''}
          </div>

          ${desktop ? '<p class="sheet-note">Окно открывается на втором мониторе. F11 — полный экран, Ctrl+Shift+M — другой монитор. Меню — в трее.</p>' : ''}
          <p class="sheet-note">Смена 1.5.1. Запросы идут напрямую в Capy API. Ключ хранится в ${keyStoreName}.</p>
        </div>
      </div>
    `;

    const backdrop = $('#settings-backdrop');
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeSettings();
    });
  }

  function closeSettings() {
    const overlay = $('#overlay-root');
    if (overlay) overlay.innerHTML = '';
  }

  async function checkConnection() {
    const result = $('#settings-check-result');
    const errorEl = $('#settings-error');
    if (!result) return;
    if (errorEl) errorEl.hidden = true;
    result.hidden = false;
    result.textContent = 'Проверяю связь…';
    try {
      await fetchProjects();
      result.textContent = 'Связь есть. Ключ работает.';
    } catch (error) {
      if (error.status === 401) result.textContent = 'Ключ не действует.';
      else if (error.status === 403) result.textContent = 'Нет доступа к проектам организации.';
      else if (error.status === 429) result.textContent = 'Capy API просит подождать.';
      else result.textContent = 'Нет связи с Capy API.';
    }
  }

  function saveBaseFromSettings() {
    const input = $('#settings-base');
    const errorEl = $('#settings-error');
    if (!input) return;
    const raw = input.value.trim();
    const checked = validateBaseUrl(raw || DEFAULT_BASE);
    if (!checked.ok) {
      if (errorEl) {
        errorEl.textContent = checked.error;
        errorEl.hidden = false;
      }
      return;
    }
    const value = checked.value;
    state.baseUrl = value;
    saveBaseUrl(value);
    closeSettings();
    showToast('Адрес сохранён');
    if (state.view === 'detail' && state.selectedThreadId) {
      const id = state.selectedThreadId;
      stopDetailTimers();
      state.detail = newDetail(id);
      renderDetailSkeleton();
      updateDetail();
      loadDetailInitial(id);
    } else if (state.view === 'list') {
      refreshList(false);
    }
  }

  async function signOut() {
    closeSettings();
    stopDetailTimers();
    clearStoredKey();
    state.apiKey = '';
    state.detail = null;
    state.selectedThreadId = null;
    state.threads = [];
    state.threadsError = null;
    state.threadsLoading = false;
    state.onboardingLoading = false;
    state.autoOpened = false;
    renderOnboarding('');
  }

  function toggleLastExpanded() {
    const detail = state.detail;
    if (!detail) return;
    detail.lastAssistantExpanded = !detail.lastAssistantExpanded;
    updateDetail();
  }

  function manualRefreshDetail() {
    const detail = state.detail;
    if (!detail) return;
    if (!detail.thread) {
      loadDetailInitial(detail.threadId);
      return;
    }
    detail.nextDelay = 2500;
    if (!detail.polling) pollDetail();
  }

  function retryDetail() {
    const detail = state.detail;
    if (!detail) return;
    detail.error = null;
    if (detail.thread) {
      updateDetail();
      manualRefreshDetail();
    } else {
      loadDetailInitial(detail.threadId);
    }
  }

  function handleAction(action) {
    switch (action) {
      case 'back':
        goBack();
        break;
      case 'refresh-list':
      case 'retry-list':
        refreshList(false);
        break;
      case 'refresh-detail':
        manualRefreshDetail();
        break;
      case 'retry-detail':
        retryDetail();
        break;
      case 'settings':
        openSettings();
        break;
      case 'sign-out':
        signOut();
        break;
      case 'desktop-display-menu':
        if (desktop) {
          try {
            window.smenaDesktop.showDisplayMenu();
          } catch {
            // The desktop bridge is optional.
          }
        }
        break;
      case 'settings-save-base':
        saveBaseFromSettings();
        break;
      case 'settings-check':
        checkConnection();
        break;
      case 'open-api-settings':
        openExternal('https://capy.ai/settings/api');
        break;
      case 'open-capy':
        openExternal('https://capy.ai/threads');
        break;
      case 'open-chat':
        openChat();
        break;
      case 'close-chat':
        closeChat();
        break;
      case 'send-chat':
        sendChatMessage();
        break;
      case 'stop-chat':
        stopChat();
        break;
      case 'attach-file': {
        const input = $('#chat-file');
        if (input) input.click();
        break;
      }
      case 'clear-search': {
        state.listQuery = '';
        const input = $('#list-search');
        if (input) {
          input.value = '';
          input.focus();
        }
        updateListContent();
        break;
      }
      case 'reset-list-filters': {
        state.listQuery = '';
        state.listFilter = 'all';
        const input = $('#list-search');
        if (input) input.value = '';
        updateListContent();
        break;
      }
      case 'copy-thread-id':
        if (state.selectedThreadId) copyText(state.selectedThreadId);
        break;
      case 'toggle-last':
        toggleLastExpanded();
        break;
      case 'toggle-advanced': {
        state.advancedOpen = !state.advancedOpen;
        const field = $('#base-url-field');
        if (field) field.hidden = !state.advancedOpen;
        const button = document.querySelector('[data-action="toggle-advanced"]');
        if (button) button.textContent = state.advancedOpen ? 'Скрыть адрес API' : 'Другой адрес API';
        break;
      }
      default:
        break;
    }
  }

  document.addEventListener('click', (event) => {
    const external = event.target.closest('a[data-external]');
    if (external) {
      event.preventDefault();
      openExternal(external.href);
      return;
    }
    const deliveryEl = event.target.closest('[data-delivery]');
    if (deliveryEl) {
      const detail = state.detail;
      if (detail) {
        detail.chatDelivery = deliveryEl.dataset.delivery;
        updateChat();
      }
      return;
    }
    const listFilterEl = event.target.closest('[data-list-filter]');
    if (listFilterEl) {
      state.listFilter = listFilterEl.dataset.listFilter;
      updateListContent();
      return;
    }
    const themeEl = event.target.closest('[data-theme-id]');
    if (themeEl) {
      const id = themeEl.dataset.themeId;
      applyTheme(id);
      saveTheme(id);
      $$('.theme-card').forEach((card) => {
        const active = card.dataset.themeId === id;
        card.classList.toggle('is-active', active);
        card.setAttribute('aria-checked', active ? 'true' : 'false');
      });
      return;
    }
    const removeAttachmentEl = event.target.closest('[data-remove-attachment]');
    if (removeAttachmentEl) {
      removeChatAttachment(Number(removeAttachmentEl.dataset.removeAttachment));
      return;
    }
    const tabEl = event.target.closest('[data-detail-tab]');
    if (tabEl) {
      setDetailTab(tabEl.dataset.detailTab);
      return;
    }
    const threadRow = event.target.closest('[data-thread-id]');
    if (threadRow) {
      openThread(threadRow.dataset.threadId);
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (actionEl) {
      handleAction(actionEl.dataset.action);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    if (state.view === 'detail' && state.detail && state.detail.thread) {
      if (!state.detail.polling) pollDetail();
    } else if (state.view === 'list' && state.apiKey) {
      refreshList(false);
    }
  });

  window.addEventListener('online', () => {
    state.offline = false;
    if (state.view === 'detail' && state.detail) {
      if (state.detail.thread) {
        updateDetail();
        if (!state.detail.polling) pollDetail();
      }
    } else if (state.view === 'list' && state.apiKey) {
      refreshList(false);
    }
  });

  window.addEventListener('offline', () => {
    state.offline = true;
    if (state.view === 'detail' && state.detail && state.detail.thread) updateDetail();
    else if (state.view === 'list') renderList();
  });

  async function boot() {
    state.baseUrl = loadBaseUrl();
    state.theme = loadTheme();
    applyTheme(state.theme);
    state.apiKey = await loadStoredKey();
    updateViewportHeight();
    window.addEventListener('resize', updateViewportHeight);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateViewportHeight);
      window.visualViewport.addEventListener('scroll', updateViewportHeight);
    }
    state.tickTimer = window.setInterval(() => {
      if (state.view === 'detail' && state.detail && state.detail.thread) updateDetail();
    }, 1000);

    if (state.apiKey) {
      showList(true);
    } else {
      renderOnboarding('');
    }
  }

  boot().catch(() => {
    renderOnboarding('Не удалось запустить приложение. Перезапусти его.');
  });
})();
