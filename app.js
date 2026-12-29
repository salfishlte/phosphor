const MAX_FILE_BYTES = 512 * 1024;
const FILE_CARD_MIN_LINES = 8;
const MAX_API_KEYS = 99;
const TRANSIENT_STATUSES = new Set([500, 502, 503, 504]);
const MAX_TRANSIENT_RETRIES = 3;
const MOBILE_BREAKPOINT = 900;

const STORAGE = {
  chats: 'chat_history_v1',
  rules: 'chat_rules_md_v1',
  apiKeys: 'chat_api_keys_v5',
  activeSelection: 'chat_active_model_v1',
  thinkLevel: 'chat_think_level_v1',
};

localStorage.removeItem('chat_dead_models_v1');

const LEGACY_KEY_STORAGE = [
  'chat_api_keys_v4',
  'chat_api_keys_v3',
  'chat_api_keys_v2',
  'chat_api_keys_v1',
];

const EXT_MAP = {
  python: 'py', py: 'py',
  cpp: 'cpp', 'c++': 'cpp', c: 'c', ino: 'ino', arduino: 'ino',
  bash: 'sh', sh: 'sh', zsh: 'sh',
  javascript: 'js', js: 'js', typescript: 'ts', ts: 'ts',
  html: 'html', css: 'css', svg: 'svg',
  json: 'json', yaml: 'yml', yml: 'yml', toml: 'toml',
  lua: 'lua', markdown: 'md', md: 'md', conf: 'conf', ini: 'ini',
};

const NON_TEXT_MODEL_KEYWORDS = [
  'embedding', 'imagen', 'veo', 'lyria', 'tts', 'whisper', 'aqa',
  'moderation', 'dall-e', 'audio', 'transcribe', 'robotics',
  'computer-use', 'nano-banana', '-image', 'realtime', 'search',
  'guard', 'orpheus', 'decision', 'gemini-omni',
];

const DEPRECATED_OR_NOISE_PATTERNS = [
  /\bgemini-(1\.0|1\.5|2\.0)\b/,
  /\bgemma-(1|2)\b/,
  /\bgpt-3\.5\b/,
  /\b(davinci|babbage|curie|ada|learnlm|bisect|antigravity)\b/,
  /-(latest|exp|preview)\b/,
  /-\d{3,4}$/,
  /-\d{2}-\d{2,4}$/,
];

const COPY_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
const DOWNLOAD_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v12m0 0-5-5m5 5 5-5M4 21h16"></path></svg>';
const CHECK_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="20 6 9 17 4 12"></polyline></svg>';
const EDIT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"></path></svg>';
const REDO_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"></path></svg>';

const noThinking = new Set();

function isMobileViewport() {
  return window.innerWidth <= MOBILE_BREAKPOINT;
}

function isAllowedModel(id, providerKind = '') {
  const s = String(id || '').toLowerCase().trim();
  if (!s) return false;
  if (NON_TEXT_MODEL_KEYWORDS.some((kw) => s.includes(kw))) return false;
  if (DEPRECATED_OR_NOISE_PATTERNS.some((rx) => rx.test(s))) return false;
  if (providerKind === 'google') return s.startsWith('gemma-') || s.startsWith('gemini-');
  return true;
}

function normalizeBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  // only a local server may default to unencrypted http
  const isLocal = /^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed);
  return `${isLocal ? 'http' : 'https'}://${trimmed}`;
}

function parseKeyInput(raw) {
  const val = String(raw || '').trim();
  if (!val) return { key: '', baseUrl: '' };

  if (val.includes('|')) {
    const [left, ...rest] = val.split('|');
    const right = rest.join('|').trim();
    const lhs = left.trim();
    if (/^(https?:\/\/|localhost[:/]|127\.0\.0\.1[:/])/i.test(lhs)) {
      return { baseUrl: normalizeBaseUrl(lhs), key: right };
    }
    return { key: lhs, baseUrl: normalizeBaseUrl(right) };
  }

  if (/^(https?:\/\/|localhost[:/]|127\.0\.0\.1[:/])/i.test(val)) {
    const parts = val.split(/\s+/);
    return { baseUrl: normalizeBaseUrl(parts[0]), key: parts.slice(1).join(' ').trim() };
  }

  return { key: val, baseUrl: '' };
}

function detectProvider(apiKey, customBaseUrl = '') {
  const base = normalizeBaseUrl(customBaseUrl);
  if (base) {
    let label = 'custom';
    try { label = new URL(base).hostname.replace(/^api\./, '').split('.')[0] || 'custom'; } catch (_) {}
    return {
      kind: 'openai',
      label,
      url: `${base}/chat/completions`,
      modelsUrl: `${base}/models`,
      defaultModel: '',
      baseUrl: base,
    };
  }
  if (apiKey.startsWith('AIza') || apiKey.startsWith('AQ.')) {
    return {
      kind: 'google',
      label: 'google',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      defaultModel: 'gemma-4-26b-a4b-it',
    };
  }
  if (apiKey.startsWith('sk-or-')) {
    return {
      kind: 'openrouter',
      label: 'openrouter',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      modelsUrl: 'https://openrouter.ai/api/v1/models',
      defaultModel: 'google/gemma-4-31b-it:free',
    };
  }
  if (apiKey.startsWith('nvapi-')) {
    return {
      kind: 'openai',
      label: 'nvidia',
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      modelsUrl: 'https://integrate.api.nvidia.com/v1/models',
      defaultModel: 'qwen/qwen3.5-397b-a17b',
    };
  }
  if (apiKey.startsWith('gsk_')) {
    return {
      kind: 'openai',
      label: 'groq',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      modelsUrl: 'https://api.groq.com/openai/v1/models',
      defaultModel: 'llama-3.3-70b-versatile',
    };
  }
  if (apiKey.startsWith('xai-')) {
    return {
      kind: 'openai',
      label: 'xai',
      url: 'https://api.x.ai/v1/chat/completions',
      modelsUrl: 'https://api.x.ai/v1/models',
      defaultModel: 'grok-3-mini',
    };
  }
  if (apiKey.startsWith('sk-')) {
    return {
      kind: 'openai',
      label: 'openai',
      url: 'https://api.openai.com/v1/chat/completions',
      modelsUrl: 'https://api.openai.com/v1/models',
      defaultModel: 'gpt-4o-mini',
    };
  }
  return null;
}

function sortParsedModels(models, providerKind) {
  const unique = [...new Set(models)];
  if (providerKind !== 'google') return unique;
  const version = (id) => Number(id.match(/(?:gemini|gemma)-(\d+(?:\.\d+)?)/)?.[1] || 0);
  return unique.sort((a, b) => version(b) - version(a) || a.localeCompare(b));
}

function normalizeKeyEntry(entry) {
  if (!entry) return null;
  const rawKey = typeof entry === 'string' ? entry : entry.key;
  const key = String(rawKey || '').trim();
  const baseUrl = typeof entry === 'object' ? normalizeBaseUrl(entry.baseUrl) : '';
  const provider = (key || baseUrl) ? detectProvider(key, baseUrl) : null;
  if (!provider) return null;

  const rawModels = Array.isArray(entry.models) ? entry.models : [];
  const models = sortParsedModels(
    rawModels.map((m) => String(m || '').trim()).filter((m) => isAllowedModel(m, provider.kind)),
    provider.kind,
  );
  const candidateSelected = String(entry.selectedModel || entry.model || '').trim();
  const selectedModel = isAllowedModel(candidateSelected, provider.kind)
    ? candidateSelected
    : (models[0] || provider.defaultModel);

  return baseUrl ? { key, baseUrl, models, selectedModel } : { key, models, selectedModel };
}

function loadStoredKeys() {
  for (const storageKey of [STORAGE.apiKeys, ...LEGACY_KEY_STORAGE]) {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) continue;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return arr.map(normalizeKeyEntry).filter(Boolean).slice(0, MAX_API_KEYS);
      }
    } catch (_) {}
  }
  return [];
}

function loadActiveSelection() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE.activeSelection) || 'null');
    if (parsed && typeof parsed === 'object') {
      return {
        keyIndex: Number.isInteger(parsed.keyIndex) ? parsed.keyIndex : 0,
        model: String(parsed.model || ''),
      };
    }
  } catch (_) {}
  return { keyIndex: 0, model: '' };
}

const state = {
  chats: [],
  currentChatId: null,
  files: [],
  isGenerating: false,
  abortController: null,
  rules: localStorage.getItem(STORAGE.rules) || '',
  apiKeys: loadStoredKeys(),
  activeSelection: loadActiveSelection(),
  draftKeys: [],
  artifact: { code: '', lang: 'text', filename: '' },
};

const els = {
  sidebarBackdrop: document.getElementById('sidebarBackdrop'),
  toggleSidebarBtn: document.getElementById('toggleSidebarBtn'),
  openSidebarBtn: document.getElementById('openSidebarBtn'),
  openSettingsBtn: document.getElementById('openSettingsBtn'),
  newChatBtn: document.getElementById('newChatBtn'),
  chatList: document.getElementById('chatList'),
  mainArea: document.getElementById('mainArea'),
  chatTitleDisplay: document.getElementById('chatTitleDisplay'),
  messagesViewport: document.getElementById('messagesViewport'),
  messagesContainer: document.getElementById('messagesContainer'),
  composerBox: document.getElementById('composerBox'),
  attachmentsBar: document.getElementById('attachmentsBar'),
  promptInput: document.getElementById('promptInput'),
  fileInput: document.getElementById('fileInput'),
  attachBtn: document.getElementById('attachBtn'),
  thinkBtn: document.getElementById('thinkBtn'),
  modelPickerWrap: document.getElementById('modelPickerWrap'),
  modelPickerBtn: document.getElementById('modelPickerBtn'),
  modelDropdown: document.getElementById('modelDropdown'),
  modelNameDisplay: document.getElementById('modelNameDisplay'),
  sendBtn: document.getElementById('sendBtn'),
  sendIcon: document.getElementById('sendIcon'),
  stopIcon: document.getElementById('stopIcon'),
  artifactPanel: document.getElementById('artifactPanel'),
  artifactTitle: document.getElementById('artifactTitle'),
  artifactCopyBtn: document.getElementById('artifactCopyBtn'),
  artifactDownloadBtn: document.getElementById('artifactDownloadBtn'),
  closeArtifactBtn: document.getElementById('closeArtifactBtn'),
  artifactCodeView: document.getElementById('artifactCodeView'),
  artifactCodeContent: document.getElementById('artifactCodeContent'),
  settingsModal: document.getElementById('settingsModal'),
  closeSettingsBtn: document.getElementById('closeSettingsBtn'),
  cancelSettingsBtn: document.getElementById('cancelSettingsBtn'),
  saveSettingsBtn: document.getElementById('saveSettingsBtn'),
  apiKeysLabel: document.getElementById('apiKeysLabel'),
  keyInputRow: document.getElementById('keyInputRow'),
  newApiKeyInput: document.getElementById('newApiKeyInput'),
  addApiKeyBtn: document.getElementById('addApiKeyBtn'),
  savedKeysList: document.getElementById('savedKeysList'),
  rulesEditor: document.getElementById('rulesEditor'),
  lightbox: document.getElementById('lightbox'),
  lightboxImg: document.getElementById('lightboxImg'),
  lightboxSave: document.getElementById('lightboxSave'),
};

function setSidebarOpen(open) {
  document.body.classList.toggle('sidebar-collapsed', !open);
}

if (isMobileViewport()) {
  setSidebarOpen(false);
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[m]));
}

function sanitizeLinks(container) {
  container.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (!/^(https?:|mailto:|#)/i.test(href)) {
      a.removeAttribute('href');
    } else if (/^https?:/i.test(href)) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  });
}

if (window.marked) {
  marked.setOptions({ breaks: true, gfm: true });
  marked.use({
    renderer: {
      image(token, _title, text) {
        const href = typeof token === 'string' ? token : (token?.href || '');
        const label = typeof token === 'string' ? text : (token?.text || 'image');
        return `<a href="${escapeHtml(href)}">${escapeHtml(label || 'image')}</a>`;
      },
      html(token) {
        const raw = typeof token === 'string' ? token : (token?.text || token?.raw || '');
        return escapeHtml(raw);
      },
    },
  });
}

function maskApiKey(key) {
  if (key.length <= 12) return '••••••••••••';
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

function copyText(text, onSuccess) {
  navigator.clipboard.writeText(text).then(() => {
    if (onSuccess) onSuccess();
  }).catch(() => {});
}

function downloadText(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function sleepWithSignal(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function formatHttpError(status, rawText) {
  if (!rawText) return `http ${status}`;
  try {
    const parsed = JSON.parse(rawText);
    const msg = parsed?.error?.message || parsed?.message;
    if (msg) return `http ${status}: ${String(msg).toLowerCase()}`;
  } catch (_) {}
  const clean = rawText.replace(/\s+/g, ' ').trim().slice(0, 160).toLowerCase();
  return `http ${status}: ${clean}`;
}

function persistApiKeys() {
  localStorage.setItem(STORAGE.apiKeys, JSON.stringify(state.apiKeys));
  localStorage.setItem(STORAGE.activeSelection, JSON.stringify(state.activeSelection));
}

function markThinkingSupport(models, isGoogle) {
  const googleReports = isGoogle && models.some((m) => m.thinking);
  for (const m of models) {
    const id = isGoogle ? String(m.name || '').replace(/^models\//, '') : m.id;
    const cannot = isGoogle
      ? googleReports && !m.thinking
      : Array.isArray(m.supported_parameters) && !m.supported_parameters.includes('reasoning');
    if (cannot) noThinking.add(id);
    else noThinking.delete(id);
  }
}

async function fetchModelsForKey(apiKey, baseUrl = '') {
  const provider = detectProvider(apiKey, baseUrl);
  if (!provider) return [];
  const isGoogle = provider.kind === 'google';

  try {
    const url = isGoogle ? `${provider.baseUrl}/models?pageSize=1000` : provider.modelsUrl;
    const headers = isGoogle
      ? { 'x-goog-api-key': apiKey }
      : (apiKey ? { Authorization: `Bearer ${apiKey}` } : {});
    const res = await fetch(url, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    markThinkingSupport((isGoogle ? data.models : data.data) || [], isGoogle);

    const ids = isGoogle
      ? (data.models || [])
        .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
      : (data.data || [])
        .sort((a, b) => (b.created || 0) - (a.created || 0))
        .map((m) => String(m.id || '').trim());

    const list = ids.filter((id) => isAllowedModel(id, provider.kind));
    return sortParsedModels(list, provider.kind);
  } catch (_) {
    return [];
  }
}

function getActiveTarget() {
  if (!state.apiKeys.length) {
    return { keyIndex: -1, key: '', baseUrl: '', model: '', providerLabel: '' };
  }
  const idx = Math.min(Math.max(0, state.activeSelection.keyIndex), state.apiKeys.length - 1);
  const entry = state.apiKeys[idx];
  const provider = detectProvider(entry.key, entry.baseUrl);
  const allowedCandidate = isAllowedModel(state.activeSelection.model, provider.kind)
    ? state.activeSelection.model
    : '';
  const model = allowedCandidate
    || entry.selectedModel
    || entry.models[0]
    || provider.defaultModel;
  return { keyIndex: idx, key: entry.key, baseUrl: entry.baseUrl || '', model, providerLabel: provider.label };
}

function updateModelBadge() {
  const target = getActiveTarget();
  els.thinkBtn.classList.toggle('hidden', (!target.key && !target.baseUrl) || noThinking.has(target.model));
  if (!target.key && !target.baseUrl) {
    els.modelNameDisplay.textContent = 'no key';
    return;
  }
  els.modelNameDisplay.textContent = (target.model || 'auto').split('/').pop().toLowerCase();
}

function renderModelDropdown() {
  els.modelDropdown.innerHTML = '';
  if (!state.apiKeys.length) {
    const empty = document.createElement('div');
    empty.className = 'model-option-btn';
    empty.textContent = 'no api keys (settings)';
    els.modelDropdown.appendChild(empty);
    return;
  }

  const active = getActiveTarget();

  state.apiKeys.forEach((entry, kIdx) => {
    const provider = detectProvider(entry.key, entry.baseUrl);
    const list = entry.models.length
      ? entry.models
      : [entry.selectedModel || provider.defaultModel].filter(Boolean);

    const groupHeader = document.createElement('div');
    groupHeader.className = 'model-group-header';
    groupHeader.textContent = `#${kIdx + 1} · ${provider.label}`;
    els.modelDropdown.appendChild(groupHeader);

    list.forEach((modelId) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isCurrent = active.keyIndex === kIdx && active.model === modelId;
      btn.className = `model-option-btn ${isCurrent ? 'active' : ''}`;
      btn.textContent = modelId.split('/').pop().toLowerCase();

      btn.addEventListener('click', () => {
        state.activeSelection = { keyIndex: kIdx, model: modelId };
        state.apiKeys[kIdx].selectedModel = modelId;
        persistApiKeys();
        updateModelBadge();
        els.modelDropdown.classList.add('hidden');
      });

      els.modelDropdown.appendChild(btn);
    });
  });
}

async function hydrateMissingModels() {
  await Promise.all(state.apiKeys.map(async (entry) => {
    const models = await fetchModelsForKey(entry.key, entry.baseUrl);
    if (!models.length) return;
    entry.models = models;
    if (!models.includes(entry.selectedModel)) entry.selectedModel = models[0];
    persistApiKeys();
    updateModelBadge();
  }));
}

function renderDraftKeys() {
  els.apiKeysLabel.textContent = `api keys (${state.draftKeys.length}/${MAX_API_KEYS})`;
  els.keyInputRow.classList.toggle('hidden', state.draftKeys.length >= MAX_API_KEYS);
  els.savedKeysList.innerHTML = '';

  state.draftKeys.forEach((entry, idx) => {
    const provider = detectProvider(entry.key, entry.baseUrl);
    const item = document.createElement('div');
    item.className = 'saved-key-item';

    const left = document.createElement('div');
    left.className = 'saved-key-left';

    const tag = document.createElement('span');
    tag.className = 'provider-tag';
    tag.textContent = provider.label;

    const codeSpan = document.createElement('span');
    codeSpan.className = 'saved-key-code';
    codeSpan.textContent = entry.key ? maskApiKey(entry.key) : (entry.baseUrl || 'local');

    left.append(tag, codeSpan);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'saved-key-remove';
    del.textContent = '×';
    del.title = 'remove';
    del.addEventListener('click', () => {
      state.draftKeys.splice(idx, 1);
      renderDraftKeys();
    });

    item.append(left, del);
    els.savedKeysList.appendChild(item);
  });
}

async function commitPendingKeyInput() {
  const { key, baseUrl } = parseKeyInput(els.newApiKeyInput.value);
  if (!key && !baseUrl) return;
  const provider = detectProvider(key, baseUrl);
  if (!provider) {
    els.newApiKeyInput.value = '';
    els.newApiKeyInput.placeholder = 'unknown key — use url | key';
    return;
  }
  if (state.draftKeys.length >= MAX_API_KEYS) return;

  if (state.draftKeys.some((item) => item.key === key && (item.baseUrl || '') === baseUrl)) {
    els.newApiKeyInput.value = '';
    return;
  }

  els.addApiKeyBtn.disabled = true;
  els.newApiKeyInput.disabled = true;
  try {
    const models = await fetchModelsForKey(key, baseUrl);
    const fallback = provider.defaultModel;
    const list = models.length ? models : (fallback ? [fallback] : []);
    const entry = {
      key,
      models: list,
      selectedModel: list.includes(fallback) ? fallback : (list[0] || ''),
    };
    if (baseUrl) entry.baseUrl = baseUrl;
    state.draftKeys.push(entry);
    els.newApiKeyInput.value = '';
    els.newApiKeyInput.placeholder = '...';
    renderDraftKeys();
  } finally {
    els.addApiKeyBtn.disabled = false;
    els.newApiKeyInput.disabled = false;
    if (!isMobileViewport()) els.newApiKeyInput.focus();
  }
}

function setModalOpen(isOpen) {
  els.settingsModal.classList.toggle('open', isOpen);
  els.settingsModal.setAttribute('aria-hidden', String(!isOpen));
}

function openSettings() {
  if (isMobileViewport()) setSidebarOpen(false);
  state.draftKeys = state.apiKeys.map((item) => ({
    key: item.key,
    ...(item.baseUrl ? { baseUrl: item.baseUrl } : {}),
    models: [...item.models],
    selectedModel: item.selectedModel,
  }));
  els.newApiKeyInput.value = '';
  els.newApiKeyInput.placeholder = '...';
  els.rulesEditor.value = state.rules;
  renderDraftKeys();
  setModalOpen(true);
}

function closeSettings() {
  setModalOpen(false);
}

async function saveSettings() {
  await commitPendingKeyInput();
  const activeKey = state.apiKeys[state.activeSelection.keyIndex]?.key;
  state.apiKeys = state.draftKeys.slice(0, MAX_API_KEYS);
  state.rules = els.rulesEditor.value;

  if (state.apiKeys.length > 0) {
    const idx = Math.max(0, state.apiKeys.findIndex((item) => item.key === activeKey));
    const entry = state.apiKeys[idx];
    state.activeSelection = {
      keyIndex: idx,
      model: entry.selectedModel || entry.models[0] || detectProvider(entry.key, entry.baseUrl).defaultModel,
    };
  } else {
    state.activeSelection = { keyIndex: 0, model: '' };
  }

  persistApiKeys();
  localStorage.setItem(STORAGE.rules, state.rules);
  updateModelBadge();
  setModalOpen(false);
}

function splitHighlighted(html) {
  const open = [];
  return html.split('\n').map((line) => {
    const prefix = open.join('');
    for (const tag of line.match(/<span[^>]*>|<\/span>/g) || []) {
      if (tag === '</span>') open.pop();
      else open.push(tag);
    }
    return prefix + line + '</span>'.repeat(open.length);
  });
}

function renderThinking(el, text) {
  if (!window.marked) {
    el.textContent = text;
    return;
  }
  el.innerHTML = marked.parse(text);
  sanitizeLinks(el);
}

function openArtifact({ code, lang = 'text', filename = '' }) {
  const cleanLang = (lang || 'text').toLowerCase();
  const wasOpen = els.artifactPanel.classList.contains('open');

  state.artifact = { code, lang: cleanLang, filename };
  els.artifactTitle.textContent = (filename || cleanLang).toLowerCase();

  const temp = document.createElement('code');
  if (cleanLang !== 'text') temp.className = `language-${cleanLang}`;
  temp.textContent = code;
  if (window.hljs && cleanLang !== 'text') {
    try { hljs.highlightElement(temp); } catch (_) {}
  }

  const lines = splitHighlighted(temp.innerHTML);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  els.artifactCodeContent.innerHTML = lines
    .map((line) => `<span class="code-line">${line || ' '}</span>`)
    .join('');

  if (wasOpen) {
    els.artifactCodeView.classList.remove('anim-swap');
    void els.artifactCodeView.offsetWidth;
    els.artifactCodeView.classList.add('anim-swap');
  }

  els.artifactPanel.classList.add('open');
  els.artifactPanel.setAttribute('aria-hidden', 'false');
}

function closeArtifact() {
  els.artifactPanel.classList.remove('open');
  els.artifactPanel.setAttribute('aria-hidden', 'true');
}

function fallbackParseMarkdown(text) {
  const parts = [];
  const fence = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;
  let last = 0;
  let m;
  while ((m = fence.exec(text)) !== null) {
    if (m.index > last) {
      parts.push(`<p>${escapeHtml(text.slice(last, m.index)).replace(/\n/g, '<br>')}</p>`);
    }
    const lang = escapeHtml(m[1] || 'code');
    parts.push(`<pre><code class="language-${lang}">${escapeHtml(m[2])}</code></pre>`);
    last = fence.lastIndex;
  }
  if (last < text.length) {
    parts.push(`<p>${escapeHtml(text.slice(last)).replace(/\n/g, '<br>')}</p>`);
  }
  return parts.join('');
}

function renderMarkdownInto(container, text) {
  container.innerHTML = window.marked ? marked.parse(text || '') : fallbackParseMarkdown(text || '');
  sanitizeLinks(container);

  return [...container.querySelectorAll('pre')].map((pre, i) => {
    const codeEl = pre.querySelector('code') || pre;
    const code = codeEl.textContent;
    const lang = codeEl.className.match(/language-(\S+)/)?.[1].toLowerCase() || 'text';
    const name = `snippet${i ? `-${i + 1}` : ''}.${EXT_MAP[lang] || 'txt'}`;
    const lines = code.trimEnd().split('\n').length;
    const isFile = lines >= FILE_CARD_MIN_LINES;

    const box = document.createElement('div');
    box.className = `code-block-wrapper${isFile ? ' file-card' : ''}`;

    if (isFile) {
      box.tabIndex = 0;
      box.innerHTML = `
        <div class="code-block-header">
          <span>${escapeHtml(`${name} · ${lines} lines`)}</span>
          <div class="row">
            <button class="icon-btn" data-act="copy" type="button" title="copy">${COPY_ICON_SVG}</button>
            <button class="icon-btn" data-act="save" type="button" title="download">${DOWNLOAD_ICON_SVG}</button>
          </div>
        </div>`;
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target === box) openArtifact({ code, lang, filename: name });
      });
      pre.before(box);
      pre.remove();
    } else {
      box.innerHTML = `
        <div class="code-block-header">
          <span>${escapeHtml(lang)}</span>
          <div class="row">
            <button class="code-action-btn" data-act="view" type="button">view</button>
            <button class="code-action-btn" data-act="copy" type="button">copy</button>
            <button class="code-action-btn" data-act="save" type="button">download</button>
          </div>
        </div>`;
      pre.before(box);
      box.append(pre);
      window.hljs?.highlightElement(codeEl);
    }

    box.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act || (isFile ? 'view' : '');
      if (act === 'view') openArtifact({ code, lang, filename: name });
      if (act === 'save') downloadText(code, name);
      if (act === 'copy') {
        const btn = e.target.closest('[data-act]');
        const before = btn.innerHTML;
        copyText(code, () => {
          btn.innerHTML = isFile ? CHECK_ICON_SVG : 'copied';
          setTimeout(() => { btn.innerHTML = before; }, 1200);
        });
      }
    });

    return { code, lang, lines };
  });
}

function formatStatsLine(stats) {
  if (!stats || !stats.tokens) return '';
  return `${stats.tokens} tok · ${stats.seconds}s · ${stats.tps} tok/s`;
}

function saveChats() {
  for (;;) {
    try {
      localStorage.setItem(STORAGE.chats, JSON.stringify(state.chats));
      return;
    } catch (_) {
      const oldest = [...state.chats].reverse()
        .flatMap((chat) => chat.messages)
        .flatMap((m) => m.files || [])
        .find((f) => f.image);
      if (!oldest) return;
      oldest.image = '';
    }
  }
}

function loadChats() {
  try {
    state.chats = JSON.parse(localStorage.getItem(STORAGE.chats) || '[]');
    state.chats.forEach((chat) => {
      chat.messages = chat.messages.filter((m) => !m.isPending || m.content);
      chat.messages.forEach((m) => delete m.isPending);
    });
  } catch (_) {
    state.chats = [];
  }
  renderSidebar();
}

function setTitle(chat) {
  els.chatTitleDisplay.textContent = (chat?.title || 'new chat').toLowerCase();
}

function renderSidebar() {
  const deleteButton = '<button class="chat-delete-btn" type="button" title="delete">×</button>';
  const chats = state.chats.map((chat) => `
    <div class="chat-item ${chat.id === state.currentChatId ? 'active' : ''}" data-chat-id="${chat.id}">
      <span class="chat-item-title">${escapeHtml((chat.title || '').toLowerCase())}</span>${deleteButton}
    </div>`);

  els.chatList.innerHTML = chats.join('') || '<div class="chats-empty">no chats yet</div>';
}

function selectChat(chatId) {
  if (chatId !== state.currentChatId) state.abortController?.abort();
  state.currentChatId = chatId;
  closeArtifact();
  if (isMobileViewport()) setSidebarOpen(false);
  renderSidebar();

  if (!chatId) {
    els.mainArea.classList.remove('chat-mode');
    els.mainArea.classList.add('welcome-mode');
    els.chatTitleDisplay.textContent = '';
    els.messagesContainer.innerHTML = '';
    return;
  }

  const chat = state.chats.find((c) => c.id === chatId);
  els.mainArea.classList.remove('welcome-mode');
  els.mainArea.classList.add('chat-mode');
  setTitle(chat);
  renderMessages(chat?.messages || []);
}

function deleteChat(chatId) {
  state.chats = state.chats.filter((c) => c.id !== chatId);
  saveChats();

  if (state.currentChatId === chatId) {
    selectChat(null);
  } else {
    renderSidebar();
  }
}

function resend(chat, index, text, files) {
  chat.messages.length = index;
  renderMessages(chat.messages);
  sendMessage({ text, files });
}

function regenerate(msg) {
  if (state.isGenerating) return;
  const chat = state.chats.find((c) => c.id === state.currentChatId);
  let index = chat ? chat.messages.indexOf(msg) : -1;
  while (index >= 0 && chat.messages[index].role !== 'user') index--;
  if (index < 0) return;
  const { content, files = [] } = chat.messages[index];
  resend(chat, index, content, files);
}

function renderMessages(messages) {
  els.messagesContainer.classList.add('no-anim');
  els.messagesContainer.innerHTML = '';
  messages.forEach((msg) => appendMessageElement(msg));
  scrollToBottom(true);
  requestAnimationFrame(() => els.messagesContainer.classList.remove('no-anim'));
}

function makeButton(label, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'code-action-btn';
  btn.textContent = label;
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

function makeIconButton(icon, title, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'icon-btn';
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.innerHTML = icon;
  btn.addEventListener('click', () => onClick(btn));
  return btn;
}

function makeUserActions(msg, bubble) {
  const bar = document.createElement('div');
  bar.className = 'msg-actions';
  bar.append(
    makeIconButton(EDIT_ICON_SVG, 'edit', () => startEdit(msg, bubble)),
    makeIconButton(COPY_ICON_SVG, 'copy', (btn) => copyText(msg.content, () => {
      btn.innerHTML = CHECK_ICON_SVG;
      setTimeout(() => { btn.innerHTML = COPY_ICON_SVG; }, 1200);
    })),
  );
  return bar;
}

function startEdit(msg, bubble) {
  if (state.isGenerating) return;
  const box = document.createElement('div');
  box.className = 'msg-edit';
  const input = document.createElement('textarea');
  input.value = msg.content;
  input.rows = Math.min(10, msg.content.split('\n').length + 1);

  const cancel = () => box.replaceWith(bubble);
  const submit = () => {
    const text = input.value.trim();
    const files = msg.files || [];
    if (text === msg.content || (!text && !files.length)) return cancel();
    const chat = state.chats.find((item) => item.id === state.currentChatId);
    const index = chat ? chat.messages.indexOf(msg) : -1;
    if (state.isGenerating || index === -1) return;
    resend(chat, index, text, files);
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      submit();
    }
  });
  box.append(input, makeButton('cancel', cancel), makeButton('send', submit));
  bubble.replaceWith(box);
  input.focus();
}

let gallery = [];
let galleryIndex = 0;

function showImage(index) {
  galleryIndex = (index + gallery.length) % gallery.length;
  const { image, name } = gallery[galleryIndex];
  els.lightboxImg.src = image;
  els.lightboxImg.classList.remove('zoomed');
  els.lightboxSave.href = image;
  els.lightboxSave.download = `${name.replace(/\.\w+$/, '')}.jpg`;
  els.lightbox.classList.toggle('single', gallery.length < 2);
  els.lightbox.classList.remove('hidden');
}

function makeThumb(file, siblings) {
  const img = new Image();
  img.src = file.image;
  img.alt = file.name;
  img.className = 'thumb';
  img.addEventListener('click', () => {
    gallery = siblings.filter((f) => f.image);
    showImage(gallery.indexOf(file));
  });
  return img;
}

function appendMessageElement(msg) {
  if (msg.role === 'user') {
    const div = document.createElement('div');
    div.className = 'msg-user';

    if (msg.files && msg.files.length > 0) {
      const attRow = document.createElement('div');
      attRow.className = 'msg-user-attachments';

      msg.files.forEach((f) => {
        const chip = document.createElement('span');
        if (f.image) {
          chip.className = 'image-chip';
          chip.replaceChildren(makeThumb(f, msg.files));
        } else {
          chip.className = 'file-chip';
          chip.textContent = f.name;
          if (typeof f.content === 'string') {
            chip.addEventListener('click', () => {
              const ext = f.name.split('.').pop()?.toLowerCase() || 'text';
              openArtifact({ code: f.content, lang: ext, filename: f.name });
            });
          }
        }
        attRow.appendChild(chip);
      });

      div.appendChild(attRow);
    }

    if (msg.content) {
      const textNode = document.createElement('div');
      textNode.textContent = msg.content;
      div.appendChild(textNode);
    }

    div.appendChild(makeUserActions(msg, div));
    els.messagesContainer.appendChild(div);
    return div;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'msg-assistant';

  const typingDots = document.createElement('div');
  typingDots.className = `typing-dots ${msg.isPending ? '' : 'hidden'}`;
  typingDots.innerHTML = '<span></span><span></span><span></span>';

  const thinkLabelText = msg.thinkDuration ? `thoughts · ${msg.thinkDuration}s` : 'thoughts';
  const thinkingDetails = document.createElement('details');
  thinkingDetails.className = `thinking-box ${msg.thinking ? '' : 'hidden'}`;
  thinkingDetails.innerHTML = `
    <summary>
      <span class="thinking-summary-left">
        <span class="thinking-dot"></span>
        <span class="thinking-label">${thinkLabelText}</span>
      </span>
      <svg class="thinking-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="9 18 15 12 9 6"></polyline>
      </svg>
    </summary>
    <div class="thinking-content"></div>
  `;

  renderThinking(thinkingDetails.querySelector('.thinking-content'), msg.thinking || '');

  const body = document.createElement('div');
  body.className = 'assistant-body';
  renderMarkdownInto(body, msg.content || '');

  const footer = document.createElement('div');
  footer.className = `msg-footer ${msg.isPending || !msg.content ? 'hidden' : ''}`;
  footer.innerHTML = `
    <button class="icon-btn copy-msg-btn" type="button" title="copy">${COPY_ICON_SVG}</button>
    <span class="msg-stats">${escapeHtml(formatStatsLine(msg.stats))}</span>
  `;

  const copyBtn = footer.querySelector('.copy-msg-btn');
  copyBtn.addEventListener('click', () => {
    copyText(msg.content, () => {
      copyBtn.innerHTML = CHECK_ICON_SVG;
      setTimeout(() => { copyBtn.innerHTML = COPY_ICON_SVG; }, 1200);
    });
  });

  const statsEl = footer.querySelector('.msg-stats');
  statsEl.before(makeIconButton(REDO_ICON_SVG, 'regenerate', () => regenerate(msg)));

  wrapper.append(typingDots, thinkingDetails, body, footer);
  els.messagesContainer.appendChild(wrapper);

  return { wrapper, typingDots, thinkingDetails, body, footer, statsEl };
}

function readTextFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(String(e.target.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file, 'utf-8');
  });
}

async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    bitmap.close();
  }
}

async function handleFiles(fileList) {
  for (const file of Array.from(fileList)) {
    try {
      if (file.type.startsWith('image/')) {
        state.files.push({ name: file.name, image: await shrinkImage(file) });
      } else if (file.size <= MAX_FILE_BYTES) {
        const content = await readTextFile(file);
        if (content.trim() && !content.includes('\u0000')) state.files.push({ name: file.name, content });
      }
    } catch (_) {}
  }
  renderAttachments();
}

function renderAttachments() {
  els.attachmentsBar.innerHTML = '';

  state.files.forEach((f, idx) => {
    const pill = document.createElement('div');
    pill.className = 'attachment-file-pill';
    pill.innerHTML = `
      <span>${escapeHtml(f.name)}</span>
      <button class="attachment-remove-inline" type="button">×</button>
    `;
    pill.querySelector('.attachment-remove-inline').addEventListener('click', () => {
      state.files.splice(idx, 1);
      renderAttachments();
    });
    if (f.image) pill.prepend(makeThumb(f, state.files));
    els.attachmentsBar.appendChild(pill);
  });
}

function splitInlineThink(rawContent, existingThinking) {
  const match = rawContent.match(/^<think>([\s\S]*?)(?:<\/think>([\s\S]*))?$/);
  if (!match) return { thinking: existingThinking, answer: rawContent };
  return {
    thinking: (existingThinking + (match[1] || '')).trim(),
    answer: (match[2] || '').trimStart(),
  };
}

function setGenerating(flag) {
  state.isGenerating = flag;
  els.sendBtn.classList.toggle('generating', flag);
  els.sendIcon.classList.toggle('hidden', flag);
  els.stopIcon.classList.toggle('hidden', !flag);
}

let stickToBottom = true;
let lastScrollTop = 0;

function scrollToBottom(force = false) {
  if (force) stickToBottom = true;
  if (stickToBottom) els.messagesViewport.scrollTop = els.messagesViewport.scrollHeight;
}

function formatUserMessageText(m) {
  let userContent = m.content || '';
  const texts = (m.files || []).filter((f) => f.content);
  if (texts.length) {
    const attached = texts
      .map((f) => `[file: ${f.name}]\n\`\`\`\n${f.content}\n\`\`\``)
      .join('\n\n');
    userContent = userContent ? `${attached}\n\n${userContent}` : attached;
  }
  return userContent;
}

const imagesOf = (m) => (m.files || []).filter((f) => f.image);

function buildOpenAiMessages(chatMessages, isGemma) {
  const rulesText = state.rules.trim();
  const apiMessages = [];

  if (rulesText && !isGemma) {
    apiMessages.push({ role: 'system', content: rulesText });
  }

  let rulesApplied = false;
  for (const m of chatMessages) {
    if (m.role === 'user') {
      let text = formatUserMessageText(m);
      if (rulesText && isGemma && !rulesApplied) {
        text = `${rulesText}\n\n${text}`;
        rulesApplied = true;
      }
      const images = imagesOf(m).map((f) => ({ type: 'image_url', image_url: { url: f.image } }));
      apiMessages.push({ role: 'user', content: images.length ? [{ type: 'text', text }, ...images] : text });
    } else if (m.role === 'assistant' && m.content && !m.isError) {
      apiMessages.push({ role: 'assistant', content: m.content });
    }
  }
  return apiMessages;
}

function buildGooglePayload(chatMessages, modelId) {
  const rulesText = state.rules.trim();
  const lower = modelId.toLowerCase();
  const isGemma3 = lower.includes('gemma-3');
  const contents = [];
  let rulesApplied = false;

  for (const m of chatMessages) {
    if (m.role === 'user') {
      let text = formatUserMessageText(m);
      if (rulesText && isGemma3 && !rulesApplied) {
        text = `${rulesText}\n\n${text}`;
        rulesApplied = true;
      }
      const images = imagesOf(m).map((f) => ({ inlineData: { mimeType: 'image/jpeg', data: f.image.split(',')[1] } }));
      const parts = text ? [{ text }, ...images] : images;
      const last = contents[contents.length - 1];
      if (last && last.role === 'user') {
        last.parts.push(...parts);
      } else {
        contents.push({ role: 'user', parts });
      }
    } else if (m.role === 'assistant' && m.content && !m.isError) {
      const last = contents[contents.length - 1];
      if (last && last.role === 'model') {
        last.parts.push({ text: m.content });
      } else {
        contents.push({ role: 'model', parts: [{ text: m.content }] });
      }
    }
  }

  const payload = { contents };
  if (rulesText && !isGemma3) {
    payload.systemInstruction = { parts: [{ text: rulesText }] };
  }
  const high = thinkLevel === 'high';
  if (lower.includes('gemma-4')) {
    payload.generationConfig = {
      thinkingConfig: high ? { thinkingLevel: 'HIGH', includeThoughts: true } : { thinkingLevel: 'MINIMAL' },
    };
  } else if (lower.includes('2.5-flash')) {
    payload.generationConfig = {
      thinkingConfig: high ? { thinkingBudget: -1, includeThoughts: true } : { thinkingBudget: 0 },
    };
  } else if (/gemini-[34]/.test(lower)) {
    payload.generationConfig = {
      thinkingConfig: { thinkingLevel: high ? 'HIGH' : 'LOW', includeThoughts: true },
    };
  }
  return payload;
}

function buildRequest(chatMessages, key, model, baseUrl = '') {
  const provider = detectProvider(key, baseUrl);
  const headers = { 'Content-Type': 'application/json' };

  if (provider.kind === 'google') {
    const cleanModel = model.replace(/^models\//, '');
    headers['x-goog-api-key'] = key;
    return {
      mode: 'google',
      headers,
      url: `${provider.baseUrl}/models/${encodeURIComponent(cleanModel)}:streamGenerateContent?alt=sse`,
      payload: buildGooglePayload(chatMessages, cleanModel),
    };
  }

  if (key) headers.Authorization = `Bearer ${key}`;
  const isGemma = model.toLowerCase().includes('gemma');
  const payload = { model, messages: buildOpenAiMessages(chatMessages, isGemma), stream: true };
  if (provider.kind === 'openrouter') payload.reasoning = { effort: thinkLevel };
  return { mode: 'openai', headers, url: provider.url, payload };
}

async function requestStream(chatMessages, signal) {
  const { key, baseUrl, model } = getActiveTarget();
  if (!key && !baseUrl) throw new Error('add an api key in settings');
  const { mode, url, headers, payload } = buildRequest(chatMessages, key, model, baseUrl);
  const post = () => fetch(url, { method: 'POST', headers, signal, body: JSON.stringify(payload) });

  for (let attempt = 1; ; attempt++) {
    let res = await post();
    if (res.status === 400 && (payload.generationConfig || payload.reasoning)) {
      delete payload.generationConfig;
      delete payload.reasoning;
      res = await post();
    }
    if (res.ok) return { res, mode };

    const errText = await res.text().catch(() => '');
    if (!TRANSIENT_STATUSES.has(res.status) || attempt >= MAX_TRANSIENT_RETRIES) {
      throw new Error(formatHttpError(res.status, errText));
    }
    await sleepWithSignal(450 * attempt, signal);
  }
}

function stableBoundary(text, from) {
  let inFence = false;
  let boundary = from;
  let offset = from;
  for (const line of text.slice(from).split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    offset += line.length + 1;
    if (!inFence && !line.trim() && /^\S/.test(text.slice(offset, offset + 1))) boundary = offset;
  }
  return boundary;
}

function createStreamRenderer(body) {
  const tail = document.createElement('div');
  let done = 0;
  return (text) => {
    if (!tail.isConnected) body.replaceChildren(tail);
    const cut = stableBoundary(text, done);
    if (cut > done) {
      const block = document.createElement('div');
      block.className = 'stream-block';
      renderMarkdownInto(block, text.slice(done, cut));
      body.insertBefore(block, tail);
      done = cut;
    }
    renderMarkdownInto(tail, text.slice(done));
  };
}

async function sendMessage(edited) {
  if (state.isGenerating) {
    state.abortController?.abort();
    return;
  }

  const text = edited ? edited.text : els.promptInput.value.trim();
  const files = edited ? edited.files : [...state.files];
  if (!text && !files.length) return;

  if (!state.currentChatId) {
    const title = (text || files[0]?.name || 'new chat').slice(0, 42).toLowerCase();
    const newChat = { id: Date.now().toString(36), title, messages: [] };
    state.currentChatId = newChat.id;
    state.chats.unshift(newChat);

    els.mainArea.classList.remove('welcome-mode');
    els.mainArea.classList.add('chat-mode');
    setTitle(newChat);
    renderSidebar();
  }

  const chat = state.chats.find((c) => c.id === state.currentChatId);
  const userMsg = { role: 'user', content: text, files };
  appendMessageElement(userMsg);

  const historySnapshot = [...chat.messages, userMsg];
  const assistantMsg = {
    role: 'assistant',
    content: '',
    thinking: '',
    stats: null,
    thinkDuration: null,
    isPending: true,
  };
  chat.messages.push(userMsg, assistantMsg);
  saveChats();

  if (!edited) {
    els.promptInput.value = '';
    els.promptInput.style.height = 'auto';
    state.files = [];
    renderAttachments();
  }
  scrollToBottom(true);

  setGenerating(true);
  const assistantUi = appendMessageElement(assistantMsg);
  const thinkingContentEl = assistantUi.thinkingDetails.querySelector('.thinking-content');
  const thinkingLabelEl = assistantUi.thinkingDetails.querySelector('.thinking-label');

  let fullThinking = '';
  let fullAnswer = '';
  let thinkingOpened = false;
  let stopReason = '';
  let renderScheduled = false;
  const renderPreview = createStreamRenderer(assistantUi.body);
  let shownThinking = '';
  let finished = false;

  const reqStart = performance.now();
  let firstTokenTime = null;
  let thinkStartTime = null;
  let thinkEndTime = null;
  let tokenChunks = 0;
  let exactOutputTokens = null;

  const thinkTicker = setInterval(() => {
    if (thinkStartTime && !thinkEndTime) {
      const sec = Math.max(1, Math.round((performance.now() - thinkStartTime) / 1000));
      thinkingLabelEl.textContent = `thinking... ${sec}s`;
    }
  }, 500);

  const flushUi = (finalPass = false) => {
    renderScheduled = false;
    const parsed = splitInlineThink(fullAnswer, fullThinking);

    if (parsed.thinking || parsed.answer || finalPass) {
      assistantUi.typingDots.classList.add('hidden');
    }

    if (parsed.thinking) {
      if (!thinkStartTime) thinkStartTime = performance.now();
      assistantUi.thinkingDetails.classList.remove('hidden');
      if (parsed.thinking !== shownThinking) {
        shownThinking = parsed.thinking;
        renderThinking(thinkingContentEl, parsed.thinking);
      }
      thinkingContentEl.scrollTop = thinkingContentEl.scrollHeight;

      if (parsed.answer && !thinkEndTime) {
        thinkEndTime = performance.now();
      }

      if (!finalPass && !thinkEndTime) {
        if (!thinkingOpened) assistantUi.thinkingDetails.open = true;
        thinkingOpened = true;
        assistantUi.thinkingDetails.classList.add('is-thinking');
      } else {
        assistantUi.thinkingDetails.classList.remove('is-thinking');
        const durSec = Math.max(1, Math.round(((thinkEndTime || performance.now()) - thinkStartTime) / 1000));
        assistantMsg.thinkDuration = durSec;
        thinkingLabelEl.textContent = `thoughts · ${durSec}s`;
      }
    }

    if (!finalPass) {
      renderPreview(parsed.answer);
      scrollToBottom(false);
      return;
    }

    delete assistantMsg.isPending;

    if (!parsed.answer && !parsed.thinking) {
      const idx = chat.messages.indexOf(assistantMsg);
      if (idx !== -1) chat.messages.splice(idx, 1);
      assistantUi.wrapper.remove();
      saveChats();
      return;
    }

    const blocks = renderMarkdownInto(assistantUi.body, parsed.answer);
    scrollToBottom(false);

    assistantMsg.thinking = parsed.thinking;
    assistantMsg.content = parsed.answer;

    const outTokens = exactOutputTokens || tokenChunks;
    if (outTokens > 0) {
      const totalSec = (performance.now() - reqStart) / 1000;
      const genSec = Math.max(0.1, (performance.now() - (firstTokenTime || reqStart)) / 1000);
      assistantMsg.stats = {
        tokens: outTokens,
        seconds: totalSec.toFixed(1),
        tps: (outTokens / genSec).toFixed(1),
      };
    }

    assistantUi.statsEl.textContent = formatStatsLine(assistantMsg.stats);
    if (parsed.answer) {
      assistantUi.footer.classList.remove('hidden');
    }
    saveChats();

    if (!isMobileViewport() && state.currentChatId === chat.id && blocks[0]?.lines >= 10) {
      openArtifact({ code: blocks[0].code, lang: blocks[0].lang });
    }
  };

  const scheduleRender = () => {
    if (renderScheduled) return;
    renderScheduled = true;
    setTimeout(() => {
      requestAnimationFrame(() => {
        if (!finished) flushUi(false);
      });
    }, Math.max(100, fullAnswer.length / 100));
  };

  try {
    state.abortController = new AbortController();
    const { res, mode } = await requestStream(historySnapshot, state.abortController.signal);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      buffer += done ? `${decoder.decode()}\n` : decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (!payload || payload === '[DONE]') continue;

        try {
          const data = JSON.parse(payload);

          if (data.error) stopReason = data.error.message || 'server error';
          const finish = data.candidates?.[0]?.finishReason || data.choices?.[0]?.finish_reason;
          if (finish && !/^(stop|tool_calls)$/i.test(finish)) stopReason = finish;

          if (mode === 'google') {
            if (data.usageMetadata?.candidatesTokenCount) {
              exactOutputTokens = data.usageMetadata.candidatesTokenCount;
            }
            const parts = data.candidates?.[0]?.content?.parts || [];
            for (const part of parts) {
              if (!part.text) continue;
              if (!firstTokenTime) firstTokenTime = performance.now();
              tokenChunks++;
              if (part.thought) {
                fullThinking += part.text;
              } else {
                fullAnswer += part.text;
              }
            }
            scheduleRender();
            continue;
          }

          const delta = data.choices?.[0]?.delta;
          if (!delta) continue;

          const thinkChunk = delta.reasoning_content || delta.reasoning || '';
          if (thinkChunk) {
            if (!firstTokenTime) firstTokenTime = performance.now();
            tokenChunks++;
            fullThinking += thinkChunk;
          }
          if (delta.content) {
            if (!firstTokenTime) firstTokenTime = performance.now();
            tokenChunks++;
            fullAnswer += delta.content;
          }
          scheduleRender();
        } catch (_) {}
      }
      if (done) break;
    }
  } catch (err) {
    if (err.name !== 'AbortError') {
      if (fullAnswer) stopReason = `connection lost: ${err.message}`;
      else {
        fullAnswer = `error (${err.message})`;
        assistantMsg.isError = true;
      }
    }
  } finally {
    if (stopReason) fullAnswer += `\n\n*[answer cut off: ${stopReason}]*`;
    clearInterval(thinkTicker);
    finished = true;
    flushUi(true);
    setGenerating(false);
  }
}

els.modelPickerBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const willOpen = els.modelDropdown.classList.contains('hidden');
  if (willOpen) renderModelDropdown();
  els.modelDropdown.classList.toggle('hidden');
});

document.addEventListener('click', (e) => {
  if (!els.modelPickerWrap.contains(e.target)) {
    els.modelDropdown.classList.add('hidden');
  }
});

els.chatList.addEventListener('click', (e) => {
  const item = e.target.closest('.chat-item');
  if (!item) return;
  const chatId = item.dataset.chatId;
  if (e.target.closest('.chat-delete-btn')) {
    deleteChat(chatId);
    return;
  }
  selectChat(chatId);
});

els.artifactCopyBtn.addEventListener('click', () => {
  copyText(state.artifact.code, () => {
    els.artifactCopyBtn.innerHTML = CHECK_ICON_SVG;
    setTimeout(() => { els.artifactCopyBtn.innerHTML = COPY_ICON_SVG; }, 1200);
  });
});

els.artifactDownloadBtn.addEventListener('click', () => {
  const ext = EXT_MAP[state.artifact.lang] || 'txt';
  downloadText(state.artifact.code, state.artifact.filename || `snippet.${ext}`);
});

els.closeArtifactBtn.addEventListener('click', closeArtifact);
els.toggleSidebarBtn.addEventListener('click', () => setSidebarOpen(false));
els.openSidebarBtn.addEventListener('click', () => setSidebarOpen(true));
els.sidebarBackdrop?.addEventListener('click', () => setSidebarOpen(false));
els.newChatBtn.addEventListener('click', () => selectChat(null));

els.openSettingsBtn.addEventListener('click', openSettings);
els.closeSettingsBtn.addEventListener('click', closeSettings);
els.cancelSettingsBtn.addEventListener('click', closeSettings);
els.saveSettingsBtn.addEventListener('click', saveSettings);
els.addApiKeyBtn.addEventListener('click', commitPendingKeyInput);

els.newApiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    commitPendingKeyInput();
  }
});

els.settingsModal.addEventListener('click', (e) => {
  if (e.target === els.settingsModal) closeSettings();
});

els.attachBtn.addEventListener('click', () => els.fileInput.click());
els.fileInput.addEventListener('change', async (e) => {
  await handleFiles(e.target.files);
  e.target.value = '';
});

els.lightbox.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (act === 'prev') showImage(galleryIndex - 1);
  if (act === 'next') showImage(galleryIndex + 1);
  if (e.target === els.lightboxImg) e.target.classList.toggle('zoomed');
  if (act === 'close' || e.target === els.lightbox) els.lightbox.classList.add('hidden');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && els.settingsModal.classList.contains('open')) closeSettings();
  if (els.lightbox.classList.contains('hidden')) return;
  if (e.key === 'Escape') els.lightbox.classList.add('hidden');
  if (e.key === 'ArrowLeft') showImage(galleryIndex - 1);
  if (e.key === 'ArrowRight') showImage(galleryIndex + 1);
});

els.promptInput.addEventListener('paste', (e) => {
  const items = Array.from(e.clipboardData?.items || []);
  const files = items.filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter(Boolean);
  if (files.length) {
    e.preventDefault();
    handleFiles(files);
  }
});

els.mainArea.addEventListener('dragover', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  els.composerBox.classList.add('drag-over');
});

els.mainArea.addEventListener('dragleave', () => {
  els.composerBox.classList.remove('drag-over');
});

els.mainArea.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  els.composerBox.classList.remove('drag-over');
  if (e.dataTransfer?.files?.length) {
    handleFiles(e.dataTransfer.files);
  }
});

els.promptInput.addEventListener('input', () => {
  els.promptInput.style.height = 'auto';
  els.promptInput.style.height = `${Math.min(els.promptInput.scrollHeight, 220)}px`;
});

els.promptInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !isMobileViewport()) {
    e.preventDefault();
    if (!state.isGenerating) sendMessage();
  }
});

els.sendBtn.addEventListener('click', () => sendMessage());

els.messagesViewport.addEventListener('scroll', () => {
  const vp = els.messagesViewport;
  if (vp.scrollHeight - vp.scrollTop - vp.clientHeight < 40) stickToBottom = true;
  else if (vp.scrollTop < lastScrollTop) stickToBottom = false;
  lastScrollTop = vp.scrollTop;
});

const followBottom = new ResizeObserver(() => scrollToBottom());
followBottom.observe(els.messagesContainer);
followBottom.observe(els.messagesViewport);

let thinkLevel = localStorage.getItem(STORAGE.thinkLevel) === 'high' ? 'high' : 'low';
els.thinkBtn.textContent = `think: ${thinkLevel}`;
els.thinkBtn.addEventListener('click', () => {
  thinkLevel = thinkLevel === 'low' ? 'high' : 'low';
  localStorage.setItem(STORAGE.thinkLevel, thinkLevel);
  els.thinkBtn.textContent = `think: ${thinkLevel}`;
});

updateModelBadge();
loadChats();
hydrateMissingModels();
