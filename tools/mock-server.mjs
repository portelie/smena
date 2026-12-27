import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const htmlPath = path.join(root, 'web', 'dist', 'index.html');
const port = Number(process.env.PORT || 8787);
const serverStart = Date.now();
const chatState = new Map();
const uploadedFiles = new Map();
let nextFileId = 1;

function chatFor(threadId) {
  if (!chatState.has(threadId)) {
    chatState.set(threadId, { messages: [], pending: [], nextId: 1, status: null });
  }
  return chatState.get(threadId);
}

function applyChat(detail, threadId) {
  const chat = chatState.get(threadId);
  if (!chat) return;
  const now = Date.now();
  for (const item of chat.pending) {
    if (!item.replied && now >= item.replyAt) {
      item.replied = true;
      chat.messages.push(makeMessage(`chat_reply_${chat.nextId++}`, 'assistant', 'Принял. Внесу правку и проверю результат.', now, { model: 'deepseek/deepseek-v4.1-flash-1214-ads' }));
    }
  }
  if (chat.messages.length) {
    detail.messages.push(...chat.messages);
    detail.thread.status = chat.status || 'working';
    detail.thread.lastActivityAt = iso(now);
    detail.thread.updatedAt = iso(now);
  } else if (chat.status) {
    detail.thread.status = chat.status;
  }
}

const project = {
  id: 'project_demo',
  code: 'DEMO',
  name: 'demo',
  description: null,
  visibility: 'shared',
  repositories: [],
  threadCount: 3,
};

function iso(ms) {
  return new Date(ms).toISOString();
}

function usage() {
  return { llmCredits: 1.24, imageCredits: 0, vmCredits: 0.42, totalCredits: 1.66 };
}

function makeThread(id, title, status, now, extra = {}) {
  const createdAt = iso(now - 3 * 60 * 60 * 1000);
  const updatedAt = iso(now - 5 * 1000);
  return {
    id,
    projectId: project.id,
    authorId: 'user_demo',
    previousAuthorId: null,
    title,
    titleCustom: true,
    status,
    archived: false,
    lastModelId: 'deepseek/deepseek-v4.1-flash-1214-ads',
    queuedAt: null,
    linearIssue: null,
    pullRequestAuthor: null,
    usage: usage(),
    createdAt,
    updatedAt,
    lastActivityAt: updatedAt,
    hasUnreads: false,
    mentionCount: 0,
    owed: false,
    needsYou: false,
    crewNeedsYou: 0,
    participated: true,
    crewMentionCount: 0,
    captain: null,
    crewCount: 0,
    member: true,
    subscribed: true,
    personal: false,
    visibility: 'private',
    ...extra,
  };
}

function makeMessage(id, source, text, createdAt, extra = {}) {
  return { id, source, text, createdAt: iso(createdAt), ...extra };
}

function makeSubagent(id, threadId, pathValue, title, status, now, extra = {}) {
  const createdAt = iso(now - 18 * 60 * 1000);
  const updatedAt = iso(now - 20 * 1000);
  return {
    id,
    threadId,
    parentId: threadId,
    subagentPath: pathValue,
    taskPath: pathValue,
    projectId: project.id,
    title,
    status,
    archived: false,
    usage: usage(),
    createdAt,
    updatedAt,
    lastActivityAt: updatedAt,
    ...extra,
  };
}

function baseMessages(now) {
  const start = now - 42 * 60 * 1000;
  return [
    makeMessage('m_user', 'user', 'Сделай iOS-приложение, которое показывает прогресс твоей работы: этап, текущее действие и сколько уже идёт смена.', start),
    makeMessage('m_read', 'tool', 'Read package.json', now - 40 * 60 * 1000, { tool: 'read' }),
    makeMessage('m_grep', 'tool', 'Search for existing progress UI', now - 38 * 60 * 1000, { tool: 'grep' }),
    makeMessage('m_search', 'tool', 'Research Capy API streaming endpoints', now - 35 * 60 * 1000, { tool: 'web_search' }),
    makeMessage('m_write1', 'tool', 'Create web/src/index.html', now - 32 * 60 * 1000, { tool: 'write' }),
    makeMessage('m_write2', 'tool', 'Create web/src/styles.css', now - 29 * 60 * 1000, { tool: 'write' }),
    makeMessage('m_edit1', 'tool', 'Edit web/src/app.js', now - 26 * 60 * 1000, { tool: 'edit' }),
    makeMessage('m_install', 'tool', 'Install dependencies', now - 22 * 60 * 1000, { tool: 'bash' }),
    makeMessage('m_test1', 'tool', 'Run the test suite', now - 18 * 60 * 1000, { tool: 'bash' }),
    makeMessage('m_build1', 'tool', 'Build the iOS app', now - 14 * 60 * 1000, { tool: 'bash' }),
    makeMessage('m_test2', 'tool', 'Check simulator logs', now - 9 * 60 * 1000, { tool: 'bash' }),
    makeMessage('m_test3', 'tool', 'Run the test suite', now - 5 * 60 * 1000, { tool: 'bash' }),
    makeMessage('m_assistant1', 'assistant', 'Собираю приложение. Проверяю сборку на iPhone.', now - 4 * 60 * 1000, { model: 'deepseek/deepseek-v4.1-flash-1214-ads' }),
    makeMessage('m_test4', 'tool', 'Build the iOS app', now - 2 * 60 * 1000, { tool: 'bash' }),
    makeMessage('m_test5', 'tool', 'Run the test suite', now - 30 * 1000, { tool: 'bash' }),
  ];
}

function workingScenario(now) {
  const thread = makeThread('thread_working', 'Собрать приложение для отслеживания прогресса', 'working', now, {
    updatedAt: iso(now - 5 * 1000),
    lastActivityAt: iso(now - 5 * 1000),
  });
  const messages = baseMessages(now);
  const subagents = [
    makeSubagent('sub_1', thread.id, '1', 'Проверить API Capy', 'working', now, { updatedAt: iso(now - 10 * 1000), lastActivityAt: iso(now - 10 * 1000) }),
    makeSubagent('sub_2', thread.id, '2', 'Собрать иконку приложения', 'done', now, { createdAt: iso(now - 26 * 60 * 1000), updatedAt: iso(now - 12 * 60 * 1000), lastActivityAt: iso(now - 12 * 60 * 1000) }),
  ];
  return { thread, messages, subagents };
}

function waitingScenario(now) {
  const thread = makeThread('thread_waiting', 'Собрать приложение для отслеживания прогресса', 'waiting', now, {
    updatedAt: iso(now - 2 * 60 * 1000),
    lastActivityAt: iso(now - 2 * 60 * 1000),
  });
  const messages = baseMessages(now).filter((m) => m.id !== 'm_test5');
  messages.push(makeMessage('m_wait', 'tool', 'Waiting for CI checks', now - 2 * 60 * 1000, { tool: 'bash' }));
  const subagents = [
    makeSubagent('sub_1', thread.id, '1', 'Проверить API Capy', 'waiting', now, { updatedAt: iso(now - 2 * 60 * 1000), lastActivityAt: iso(now - 2 * 60 * 1000) }),
  ];
  return { thread, messages, subagents };
}

function doneScenario(now) {
  const thread = makeThread('thread_done', 'Собрать приложение для отслеживания прогресса', 'idle', now, {
    updatedAt: iso(now - 60 * 1000),
    lastActivityAt: iso(now - 60 * 1000),
  });
  const messages = baseMessages(now).filter((m) => !['m_test4', 'm_test5', 'm_assistant1'].includes(m.id));
  messages.push(makeMessage('m_commit', 'tool', 'git commit -m "Add Smena iOS app"', now - 4 * 60 * 1000, { tool: 'bash' }));
  messages.push(makeMessage('m_push', 'tool', 'git push origin feature/smena', now - 3 * 60 * 1000, { tool: 'bash' }));
  messages.push(makeMessage('m_pr', 'tool', 'gh pr create --title "Add Smena"', now - 2 * 60 * 1000, { tool: 'bash' }));
  messages.push(makeMessage('m_assistant_final', 'assistant', 'Готово. PR открыт: https://github.com/example/smena/pull/1\n\nЧто внутри:\n- Нативный iOS-шелл на SwiftUI и WKWebView\n- Экран смены с маршрутом этапов и оценкой прогресса\n- Пульс последних действий и список субагентов\n- Ключ хранится в Keychain, запросы идут напрямую в Capy API\n- Онбординг с проверкой ключа и настройками адреса API\n- Обработка ожидания, ошибок и запроса ответа', now - 60 * 1000, { model: 'deepseek/deepseek-v4.1-flash-1214-ads' }));
  const subagents = [
    makeSubagent('sub_1', thread.id, '1', 'Проверить API Capy', 'done', now, { updatedAt: iso(now - 10 * 60 * 1000), lastActivityAt: iso(now - 10 * 60 * 1000) }),
    makeSubagent('sub_2', thread.id, '2', 'Собрать иконку приложения', 'done', now, { createdAt: iso(now - 26 * 60 * 1000), updatedAt: iso(now - 12 * 60 * 1000), lastActivityAt: iso(now - 12 * 60 * 1000) }),
  ];
  return { thread, messages, subagents };
}

function failedScenario(now) {
  const thread = makeThread('thread_failed', 'Собрать приложение для отслеживания прогресса', 'failed', now, {
    updatedAt: iso(now - 2 * 60 * 1000),
    lastActivityAt: iso(now - 2 * 60 * 1000),
  });
  const messages = baseMessages(now).filter((m) => !['m_test5', 'm_assistant1'].includes(m.id));
  messages.push(makeMessage('m_assistant_fail', 'assistant', 'Не удалось собрать проект: Xcode не нашёл схему Smena. Проверь project.yml и повтори сборку.', now - 2 * 60 * 1000, { model: 'deepseek/deepseek-v4.1-flash-1214-ads' }));
  const subagents = [
    makeSubagent('sub_1', thread.id, '1', 'Проверить API Capy', 'done', now, { updatedAt: iso(now - 10 * 60 * 1000), lastActivityAt: iso(now - 10 * 60 * 1000) }),
  ];
  return { thread, messages, subagents };
}

function needsScenario(now) {
  const thread = makeThread('thread_needs', 'Выбрать bundle id для приложения', 'waiting', now, {
    needsYou: true,
    updatedAt: iso(now - 60 * 1000),
    lastActivityAt: iso(now - 60 * 1000),
  });
  const start = now - 12 * 60 * 1000;
  const messages = [
    makeMessage('n_user', 'user', 'Собери iOS-приложение. Bundle id пока не выбран.', start),
    makeMessage('n_read', 'tool', 'Read ios/project.yml', now - 10 * 60 * 1000, { tool: 'read' }),
    makeMessage('n_ask', 'tool', 'Ask user: which bundle id?', now - 2 * 60 * 1000, { tool: 'bash' }),
    makeMessage('n_assistant', 'assistant', 'Нужно выбрать bundle id: ai.capy.smena или com.portel.smena. От выбора зависит подпись сборки.', now - 60 * 1000, { model: 'deepseek/deepseek-v4.1-flash-1214-ads' }),
  ];
  return { thread, messages, subagents: [] };
}

function liveScenario(now) {
  const thread = makeThread('thread_live', 'Живая смена: собрать приложение', 'working', now, {
    updatedAt: iso(now - 1000),
    lastActivityAt: iso(now - 1000),
  });
  const script = [
    ['read', 'Read package.json'],
    ['grep', 'Search for existing progress UI'],
    ['web_search', 'Research Capy API streaming endpoints'],
    ['write', 'Create web/src/index.html'],
    ['write', 'Create web/src/styles.css'],
    ['edit', 'Edit web/src/app.js'],
    ['bash', 'Install dependencies'],
    ['bash', 'Run the test suite'],
    ['bash', 'Build the iOS app'],
    ['bash', 'Run the test suite'],
    ['bash', 'git commit -m "Add Smena"'],
    ['bash', 'git push origin feature/smena'],
    ['bash', 'gh pr create --title "Add Smena"'],
  ];
  const step = Math.min(script.length, Math.floor((now - serverStart) / 3000) + 1);
  const start = now - 10 * 60 * 1000;
  const messages = [makeMessage('live_user', 'user', 'Собери iOS-приложение для отслеживания прогресса.', start)];
  for (let i = 0; i < step; i += 1) {
    const [tool, text] = script[i];
    messages.push(makeMessage(`live_tool_${i}`, 'tool', text, now - (step - i) * 3000, { tool }));
  }
  const subagents = [
    makeSubagent('live_sub_1', thread.id, '1', 'Проверить API Capy', 'working', now, { updatedAt: iso(now - 1000), lastActivityAt: iso(now - 1000) }),
  ];
  return { thread, messages, subagents };
}

function idleRecent(now) {
  return makeThread('thread_idle', 'Разобрать логи Telegram-бота', 'idle', now, {
    updatedAt: iso(now - 2 * 60 * 60 * 1000),
    lastActivityAt: iso(now - 2 * 60 * 60 * 1000),
  });
}

function scenarioData(name) {
  const now = Date.now();
  if (name === 'empty') return { threads: [], details: new Map() };
  if (name === 'live') {
    const live = liveScenario(now);
    return { threads: [live.thread], details: new Map([[live.thread.id, live]]) };
  }
  if (name === 'waiting') {
    const waiting = waitingScenario(now);
    const done = doneScenario(now);
    return { threads: [waiting.thread, done.thread], details: new Map([[waiting.thread.id, waiting], [done.thread.id, done]]) };
  }
  if (name === 'done') {
    const done = doneScenario(now);
    return { threads: [done.thread, idleRecent(now)], details: new Map([[done.thread.id, done]]) };
  }
  if (name === 'failed') {
    const failed = failedScenario(now);
    const done = doneScenario(now);
    return { threads: [failed.thread, done.thread], details: new Map([[failed.thread.id, failed], [done.thread.id, done]]) };
  }
  if (name === 'needs') {
    const needs = needsScenario(now);
    const done = doneScenario(now);
    return { threads: [needs.thread, done.thread], details: new Map([[needs.thread.id, needs], [done.thread.id, done]]) };
  }
  const working = workingScenario(now);
  const done = doneScenario(now);
  return { threads: [working.thread, done.thread, idleRecent(now)], details: new Map([[working.thread.id, working], [done.thread.id, done]]) };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization,content-type',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendHtml(res) {
  const html = fs.readFileSync(htmlPath);
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': html.length,
    'Cache-Control': 'no-store',
  });
  res.end(html);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'authorization,content-type',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    });
    res.end();
    return;
  }

  if (url.pathname === '/' || url.pathname === '/index.html') {
    sendHtml(res);
    return;
  }
  if (url.pathname === '/health') {
    sendJson(res, 200, { ok: true });
    return;
  }
  if (url.pathname === '/reset') {
    chatState.clear();
    uploadedFiles.clear();
    nextFileId = 1;
    sendJson(res, 200, { ok: true });
    return;
  }

  const scenario = url.searchParams.get('scenario') || 'working';
  const data = scenarioData(scenario);
  const auth = req.headers.authorization || '';
  if (auth === 'Bearer bad-key') {
    sendJson(res, 401, { _tag: 'capy/Unauthorized' });
    return;
  }

  if (url.pathname === '/api/v1/projects') {
    sendJson(res, 200, { items: [project] });
    return;
  }

  if (url.pathname === '/api/v1/threads') {
    sendJson(res, 200, { items: data.threads, cursor: null });
    return;
  }

  if (url.pathname === '/api/v1/files' && req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch {
      sendJson(res, 400, { _tag: 'capy/InvalidRequest' });
      return;
    }
    const files = Array.isArray(body.files) ? body.files : [];
    if (!files.length) {
      sendJson(res, 400, { _tag: 'capy/InvalidRequest' });
      return;
    }
    const targets = files.map((file) => {
      const fileId = `file_${nextFileId++}`;
      uploadedFiles.set(fileId, {
        name: typeof file.name === 'string' ? file.name : 'file',
        mediaType: typeof file.mediaType === 'string' ? file.mediaType : 'application/octet-stream',
        sizeBytes: Number(file.sizeBytes) || 0,
      });
      return {
        fileId,
        url: `http://127.0.0.1:${port}/upload/${fileId}`,
        expiresAt: iso(Date.now() + 60 * 60 * 1000),
      };
    });
    sendJson(res, 200, { targets });
    return;
  }

  const uploadMatch = url.pathname.match(/^\/upload\/([^/]+)$/);
  if (uploadMatch && req.method === 'PUT') {
    const fileId = decodeURIComponent(uploadMatch[1]);
    try {
      const bytes = await readBody(req);
      const meta = uploadedFiles.get(fileId);
      if (meta) meta.uploadedBytes = bytes.length;
    } catch {
      // Ignore mock upload read errors.
    }
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'content-type',
      'Access-Control-Allow-Methods': 'PUT,OPTIONS',
      'Content-Length': '0',
    });
    res.end();
    return;
  }

  const interruptMatch = url.pathname.match(/^\/api\/v1\/threads\/([^/]+)\/interrupt$/);
  if (interruptMatch && req.method === 'POST') {
    const id = decodeURIComponent(interruptMatch[1]);
    const detail = data.details.get(id);
    if (!detail) {
      sendJson(res, 404, { _tag: 'capy/ThreadNotFound', threadId: id });
      return;
    }
    const chat = chatFor(id);
    chat.status = 'idle';
    chat.pending = [];
    sendJson(res, 200, { id: `interrupt_${Date.now()}`, deduped: false });
    return;
  }

  const messagePostMatch = url.pathname.match(/^\/api\/v1\/threads\/([^/]+)\/message$/);
  if (messagePostMatch && req.method === 'POST') {
    const id = decodeURIComponent(messagePostMatch[1]);
    const detail = data.details.get(id);
    if (!detail) {
      sendJson(res, 404, { _tag: 'capy/ThreadNotFound', threadId: id });
      return;
    }
    let body;
    try {
      body = await readJson(req);
    } catch {
      sendJson(res, 400, { _tag: 'capy/InvalidRequest' });
      return;
    }
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const files = Array.isArray(body.files) ? body.files : [];
    if (!text && files.length === 0) {
      sendJson(res, 400, { _tag: 'capy/InvalidRequest' });
      return;
    }
    const chat = chatFor(id);
    chat.status = 'working';
    const clientKey = typeof body.clientKey === 'string' ? body.clientKey : undefined;
    const existing = clientKey ? chat.messages.find((m) => m.clientKey === clientKey) : null;
    if (existing) {
      sendJson(res, 200, { id: existing.id, deduped: true });
      return;
    }
    const delivery = ['queue', 'steer', 'interrupt'].includes(body.delivery) ? body.delivery : 'interrupt';
    const attachments = files.map((item) => {
      const meta = uploadedFiles.get(item.fileId) || {};
      return {
        file: {
          fileId: item.fileId,
          name: item.name || meta.name || 'Файл',
          mediaType: meta.mediaType || 'application/octet-stream',
          sizeBytes: meta.sizeBytes || 0,
        },
      };
    });
    const message = makeMessage(`chat_user_${chat.nextId++}`, 'user', text, Date.now(), {
      ...(clientKey ? { clientKey } : {}),
      delivery,
      ...(attachments.length ? { attachments } : {}),
    });
    chat.messages.push(message);
    chat.pending.push({ id: message.id, replyAt: Date.now() + 1600, replied: false });
    sendJson(res, 200, { id: message.id, deduped: false });
    return;
  }

  const threadMatch = url.pathname.match(/^\/api\/v1\/threads\/([^/]+)$/);
  if (threadMatch) {
    const id = decodeURIComponent(threadMatch[1]);
    const detail = data.details.get(id);
    if (!detail) {
      sendJson(res, 404, { _tag: 'capy/ThreadNotFound', threadId: id });
      return;
    }
    applyChat(detail, id);
    sendJson(res, 200, detail.thread);
    return;
  }

  const messagesMatch = url.pathname.match(/^\/api\/v1\/threads\/([^/]+)\/messages$/);
  if (messagesMatch) {
    const id = decodeURIComponent(messagesMatch[1]);
    const detail = data.details.get(id);
    if (!detail) {
      sendJson(res, 404, { _tag: 'capy/ThreadNotFound', threadId: id });
      return;
    }
    applyChat(detail, id);
    sendJson(res, 200, { items: detail.messages, cursor: null, beforeCursor: null });
    return;
  }

  const subagentsMatch = url.pathname.match(/^\/api\/v1\/threads\/([^/]+)\/subagents$/);
  if (subagentsMatch) {
    const id = decodeURIComponent(subagentsMatch[1]);
    const detail = data.details.get(id);
    if (!detail) {
      sendJson(res, 404, { _tag: 'capy/ThreadNotFound', threadId: id });
      return;
    }
    sendJson(res, 200, { items: detail.subagents, cursor: null });
    return;
  }

  sendJson(res, 404, { _tag: 'capy/NotFound' });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Mock server: http://127.0.0.1:${port}`);
  console.log(`Open: http://127.0.0.1:${port}/?api=/api/v1&scenario=working`);
});
