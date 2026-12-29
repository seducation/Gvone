import type { BotProvider, McpToolSummary } from '../types/chat';
import { canUseNativeHttp, nativeHttpRequest } from './capacitorHttp';
import { isCapacitorNative } from './notifications';

const SESSION_KEY_PREFIX = 'relay_bot_key_v1_';
const LOCAL_KEY_PREFIX = 'relay_bot_key_local_v1_';
const ROUTER_SESSION_PREFIX = 'relay_bot_router_key_v1_';
const ROUTER_LOCAL_PREFIX = 'relay_bot_router_local_v1_';
const TOOLS_CACHE_PREFIX = 'relay_bot_tools_v1_';

// In-memory cache so keys never need to leave the user's device or touch the shared database
const memoryKeys = new Map<string, string>();
const memoryRouterKeys = new Map<string, string>();
const memoryTools = new Map<string, McpToolSummary[]>();

export function saveBotKey(conversationId: string, apiKey: string, rememberOnDevice: boolean): void {
  const trimmed = apiKey.trim();
  if (!conversationId) return;
  if (!trimmed) {
    removeBotKey(conversationId);
    return;
  }
  memoryKeys.set(conversationId, trimmed);
  try {
    if (rememberOnDevice) {
      localStorage.setItem(`${LOCAL_KEY_PREFIX}${conversationId}`, trimmed);
      sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${conversationId}`);
    } else {
      sessionStorage.setItem(`${SESSION_KEY_PREFIX}${conversationId}`, trimmed);
      localStorage.removeItem(`${LOCAL_KEY_PREFIX}${conversationId}`);
    }
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export function loadBotKey(conversationId: string): string {
  if (!conversationId) return '';
  const mem = memoryKeys.get(conversationId);
  if (mem) return mem;
  try {
    const sess = sessionStorage.getItem(`${SESSION_KEY_PREFIX}${conversationId}`);
    if (sess) {
      memoryKeys.set(conversationId, sess);
      return sess;
    }
    const local = localStorage.getItem(`${LOCAL_KEY_PREFIX}${conversationId}`);
    if (local) {
      memoryKeys.set(conversationId, local);
      return local;
    }
  } catch {
    // Ignore
  }
  return '';
}

export function isBotKeyRemembered(conversationId: string): boolean {
  try {
    return Boolean(localStorage.getItem(`${LOCAL_KEY_PREFIX}${conversationId}`));
  } catch {
    return false;
  }
}

export function removeBotKey(conversationId: string): void {
  memoryKeys.delete(conversationId);
  try {
    sessionStorage.removeItem(`${SESSION_KEY_PREFIX}${conversationId}`);
    localStorage.removeItem(`${LOCAL_KEY_PREFIX}${conversationId}`);
  } catch {
    // Ignore
  }
}

export function saveBotRouterKey(conversationId: string, apiKey: string, rememberOnDevice: boolean): void {
  const trimmed = apiKey.trim();
  if (!conversationId) return;
  if (!trimmed) {
    memoryRouterKeys.delete(conversationId);
    try {
      sessionStorage.removeItem(`${ROUTER_SESSION_PREFIX}${conversationId}`);
      localStorage.removeItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`);
    } catch {
      // Ignore
    }
    return;
  }
  memoryRouterKeys.set(conversationId, trimmed);
  try {
    if (rememberOnDevice) {
      localStorage.setItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`, trimmed);
      sessionStorage.removeItem(`${ROUTER_SESSION_PREFIX}${conversationId}`);
    } else {
      sessionStorage.setItem(`${ROUTER_SESSION_PREFIX}${conversationId}`, trimmed);
      localStorage.removeItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`);
    }
  } catch {
    // Ignore
  }
}

export function loadBotRouterKey(conversationId: string): string {
  if (!conversationId) return '';
  const mem = memoryRouterKeys.get(conversationId);
  if (mem) return mem;
  try {
    const sess = sessionStorage.getItem(`${ROUTER_SESSION_PREFIX}${conversationId}`);
    if (sess) {
      memoryRouterKeys.set(conversationId, sess);
      return sess;
    }
    const local = localStorage.getItem(`${ROUTER_LOCAL_PREFIX}${conversationId}`);
    if (local) {
      memoryRouterKeys.set(conversationId, local);
      return local;
    }
  } catch {
    // Ignore
  }
  return '';
}

export function saveCachedMcpTools(conversationId: string, tools: McpToolSummary[]): void {
  memoryTools.set(conversationId, tools);
  try {
    sessionStorage.setItem(`${TOOLS_CACHE_PREFIX}${conversationId}`, JSON.stringify(tools));
  } catch {
    // Ignore
  }
}

export function loadCachedMcpTools(conversationId: string): McpToolSummary[] {
  const mem = memoryTools.get(conversationId);
  if (mem) return mem;
  try {
    const raw = sessionStorage.getItem(`${TOOLS_CACHE_PREFIX}${conversationId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryTools.set(conversationId, parsed);
        return parsed;
      }
    }
  } catch {
    // Ignore
  }
  return [];
}

export interface BotHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface BotChatResponse {
  text: string;
  model?: string;
  toolName?: string;
  tools?: McpToolSummary[];
}

function normalizeAlternatingHistory(messages: BotHistoryTurn[]): BotHistoryTurn[] {
  const cleaned = messages
    .map((m) => ({ role: m.role, content: (m.content || '').trim() }))
    .filter((m) => Boolean(m.content));

  // Drop leading assistant welcome messages so providers like Gemini always start with a user turn
  while (cleaned.length > 0 && cleaned[0].role === 'assistant') {
    cleaned.shift();
  }

  const merged: BotHistoryTurn[] = [];
  for (const turn of cleaned.slice(-16)) {
    const prev = merged[merged.length - 1];
    if (prev && prev.role === turn.role) {
      prev.content = `${prev.content}\n\n${turn.content}`;
    } else {
      merged.push({ ...turn });
    }
  }
  return merged;
}

function buildNativeMcpHeaders(apiKey?: string, sessionId?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'User-Agent': 'GvoneMCPBot/1.0',
  };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;
  return headers;
}

function parseNativeMcpBody(rawText: string, contentType: string): any {
  const raw = rawText.slice(0, 1024 * 1024);
  if (!raw.trim()) return null;
  if (contentType.includes('text/event-stream') || /^event:|^data:/m.test(raw)) {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    for (let i = dataLines.length - 1; i >= 0; i--) {
      try {
        const parsed = JSON.parse(dataLines[i]);
        if (parsed && (parsed.result !== undefined || parsed.error !== undefined)) {
          return parsed;
        }
      } catch {
        // Keep scanning SSE chunks
      }
    }
    throw new Error('MCP server returned an unreadable event stream.');
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error('MCP server did not return valid JSON-RPC.');
  }
}

async function nativeMcpRpcCall(
  endpoint: string,
  method: string,
  params: Record<string, unknown> | undefined,
  id: number | null,
  apiKey?: string,
  sessionId?: string
): Promise<{ result: any; sessionId?: string }> {
  const body: Record<string, unknown> = { jsonrpc: '2.0', method };
  if (params !== undefined) body.params = params;
  if (id !== null) body.id = id;
  const res = await nativeHttpRequest({
    url: endpoint,
    method: 'POST',
    headers: buildNativeMcpHeaders(apiKey, sessionId),
    data: body,
    responseType: 'text',
    connectTimeout: 15000,
    readTimeout: 20000,
  });
  if (!res.ok) {
    throw new Error(`MCP server returned HTTP ${res.status}.`);
  }
  const nextSession = res.headers['mcp-session-id'] || sessionId;
  if (id === null) return { result: null, sessionId: nextSession };
  const parsed = parseNativeMcpBody(res.text, res.headers['content-type'] || '');
  if (parsed?.error) {
    throw new Error(
      typeof parsed.error?.message === 'string'
        ? parsed.error.message
        : 'MCP server returned an error.'
    );
  }
  return { result: parsed?.result ?? null, sessionId: nextSession };
}

async function nativeInitMcpAndListTools(endpoint: string, apiKey?: string) {
  let sessionId: string | undefined;
  let serverName: string | undefined;
  try {
    const init = await nativeMcpRpcCall(
      endpoint,
      'initialize',
      {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'GvoneChatBot', version: '1.0.0' },
      },
      1,
      apiKey
    );
    sessionId = init.sessionId;
    serverName =
      typeof init.result?.serverInfo?.name === 'string' ? init.result.serverInfo.name : undefined;
    await nativeMcpRpcCall(endpoint, 'notifications/initialized', undefined, null, apiKey, sessionId).catch(
      () => {}
    );
  } catch {
    // Some stateless MCP servers allow direct tools/list without initialize
  }
  const list = await nativeMcpRpcCall(endpoint, 'tools/list', {}, 2, apiKey, sessionId);
  const rawTools = Array.isArray(list.result?.tools) ? list.result.tools : [];
  const tools: McpToolSummary[] = rawTools
    .filter((t: any) => t && typeof t.name === 'string')
    .slice(0, 40)
    .map((t: any) => ({
      name: String(t.name).slice(0, 80),
      description: typeof t.description === 'string' ? t.description.slice(0, 320) : '',
      inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : undefined,
    }));
  return { serverName, tools, sessionId };
}

function formatMcpOutput(result: any): string {
  if (!result) return '(Empty response from MCP tool)';
  if (Array.isArray(result.content)) {
    const parts = result.content
      .map((c: any) => {
        if (c?.type === 'text' && typeof c.text === 'string') return c.text;
        if (c?.type === 'resource' && typeof c.resource?.text === 'string') return c.resource.text;
        return JSON.stringify(c);
      })
      .filter(Boolean);
    if (parts.length > 0) return parts.join('\n\n').slice(0, 4000);
  }
  if (typeof result === 'string') return result.slice(0, 4000);
  return JSON.stringify(result, null, 2).slice(0, 4000);
}

function extractGeminiInteractionText(data: any): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data?.steps)) {
    const parts: string[] = [];
    for (const step of data.steps) {
      if (step?.type !== 'model_output') continue;
      if (Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    const joined = parts.join('').trim();
    if (joined) return joined;
  }
  return '';
}

async function nativeGeminiChat(input: {
  apiKey: string;
  model?: string;
  systemPrompt?: string;
  messages: BotHistoryTurn[];
}): Promise<{ text: string; model: string }> {
  const model = (input.model || 'gemini-helium').trim() || 'gemini-helium';
  const history = normalizeAlternatingHistory(input.messages);
  if (history.length === 0) throw new Error('Message cannot be empty.');
  const interactionInput =
    history.length === 1 && history[0].role === 'user'
      ? history[0].content
      : history.map((m) =>
          m.role === 'assistant'
            ? { type: 'model_output', content: [{ type: 'text', text: m.content }] }
            : { type: 'user_input', content: [{ type: 'text', text: m.content }] }
        );
  const res = await nativeHttpRequest({
    url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': input.apiKey,
    },
    data: {
      model,
      input: interactionInput,
      ...(input.systemPrompt ? { system_instruction: input.systemPrompt } : {}),
      store: false,
    },
    responseType: 'text',
    connectTimeout: 15000,
    readTimeout: 35000,
  });
  let data: any = {};
  try {
    data = JSON.parse(res.text || '{}');
  } catch {
    data = {};
  }
  if (!res.ok) {
    const msg =
      typeof data?.error?.message === 'string'
        ? data.error.message
        : `Gemini API returned HTTP ${res.status}.`;
    throw new Error(msg);
  }
  const text = extractGeminiInteractionText(data);
  if (!text) throw new Error('Gemini returned an empty response.');
  return { text: text.slice(0, 4000), model };
}

async function nativeOpenAiChat(input: {
  apiKey: string;
  model?: string;
  endpoint?: string;
  systemPrompt?: string;
  messages: BotHistoryTurn[];
}): Promise<{ text: string; model: string }> {
  const model = (input.model || 'gpt-4o-mini').trim() || 'gpt-4o-mini';
  const baseRaw = (input.endpoint || 'https://api.openai.com/v1').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(baseRaw)) {
    throw new Error('Enter a valid public http:// or https:// API base URL.');
  }
  const apiUrl = baseRaw.endsWith('/chat/completions')
    ? baseRaw
    : `${baseRaw}/chat/completions`;
  const history = normalizeAlternatingHistory(input.messages);
  if (history.length === 0) throw new Error('Message cannot be empty.');
  const payloadMessages = [
    ...(input.systemPrompt ? [{ role: 'system', content: input.systemPrompt }] : []),
    ...history.map((m) => ({ role: m.role, content: m.content })),
  ];
  const res = await nativeHttpRequest({
    url: apiUrl,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.apiKey}`,
    },
    data: { model, messages: payloadMessages },
    responseType: 'text',
    connectTimeout: 15000,
    readTimeout: 35000,
  });
  let data: any = {};
  try {
    data = JSON.parse(res.text || '{}');
  } catch {
    data = {};
  }
  if (!res.ok) {
    const msg =
      typeof data?.error?.message === 'string'
        ? data.error.message
        : `API returned HTTP ${res.status}.`;
    throw new Error(msg);
  }
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('Model returned an empty response.');
  return { text: text.slice(0, 4000), model: String(data?.model || model) };
}

export async function fetchMcpTools(input: {
  endpoint: string;
  apiKey?: string;
}): Promise<{ serverName?: string; tools: McpToolSummary[] }> {
  const endpoint = input.endpoint.trim();
  if (!/^https?:\/\/.+/i.test(endpoint)) {
    throw new Error('Enter a valid http:// or https:// MCP server URL.');
  }

  if (isCapacitorNative()) {
    if (!canUseNativeHttp()) {
      throw new Error('Native HTTP is unavailable in this APK build.');
    }
    return nativeInitMcpAndListTools(endpoint, input.apiKey?.trim() || undefined);
  }

  const res = await fetch('./api/bot/mcp/tools', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint,
      apiKey: input.apiKey?.trim() || undefined,
    }),
  });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Could not connect to MCP server (HTTP ${res.status}).`
    );
  }
  return {
    serverName: typeof data?.serverName === 'string' ? data.serverName : undefined,
    tools: Array.isArray(data?.tools) ? data.tools : [],
  };
}

export async function sendBotChat(input: {
  provider: BotProvider;
  apiKey?: string;
  model?: string;
  endpoint?: string;
  systemPrompt?: string;
  messages: BotHistoryTurn[];
  toolCall?: { name: string; arguments: Record<string, unknown> };
  mcpRouterProvider?: 'gemini' | 'openai';
  mcpRouterApiKey?: string;
  mcpRouterModel?: string;
}): Promise<BotChatResponse> {
  // Inside the Android APK there is no local /api/bot/chat server — call provider endpoints natively via CapacitorHttp
  if (isCapacitorNative()) {
    if (!canUseNativeHttp()) {
      throw new Error('Native HTTP is unavailable in this APK build.');
    }
    const apiKey = input.apiKey?.trim() || '';
    if (input.provider === 'gemini') {
      if (!apiKey) throw new Error('Add your Gemini API key to talk to this bot.');
      return nativeGeminiChat({
        apiKey,
        model: input.model,
        systemPrompt: input.systemPrompt,
        messages: input.messages,
      });
    }
    if (input.provider === 'openai') {
      if (!apiKey) throw new Error('Add your OpenAI / ChatGPT API key to talk to this bot.');
      return nativeOpenAiChat({
        apiKey,
        model: input.model,
        endpoint: input.endpoint,
        systemPrompt: input.systemPrompt,
        messages: input.messages,
      });
    }
    if (input.provider === 'mcp') {
      const endpoint = input.endpoint?.trim() || '';
      if (!/^https?:\/\/.+/i.test(endpoint)) {
        throw new Error('Enter a valid public http:// or https:// MCP server URL.');
      }
      if (input.toolCall?.name) {
        const { sessionId } = await nativeInitMcpAndListTools(endpoint, apiKey || undefined);
        const called = await nativeMcpRpcCall(
          endpoint,
          'tools/call',
          { name: input.toolCall.name, arguments: input.toolCall.arguments || {} },
          3,
          apiKey || undefined,
          sessionId
        );
        return {
          text: formatMcpOutput(called.result),
          toolName: input.toolCall.name,
        };
      }
      const { serverName, tools, sessionId } = await nativeInitMcpAndListTools(
        endpoint,
        apiKey || undefined
      );
      const latestUserText =
        [...input.messages].reverse().find((m) => m.role === 'user')?.content?.trim() || '';
      if (tools.length === 0) {
        return {
          text: `Connected to ${serverName || endpoint}, but this MCP server exposed no tools.`,
          tools: [],
        };
      }
      const routerKey = input.mcpRouterApiKey?.trim() || '';
      if (input.mcpRouterProvider && routerKey) {
        const catalog = tools
          .map(
            (t) =>
              `- ${t.name}: ${t.description || 'No description'} | schema: ${JSON.stringify(
                t.inputSchema || {}
              ).slice(0, 320)}`
          )
          .join('\n');
        const routerSystem =
          `You are an MCP tool router. Available tools:\n${catalog}\n\n` +
          `Return ONLY valid JSON with no markdown: either {"action":"call","tool":"<exact_tool_name>","arguments":{...}} ` +
          `or {"action":"reply","text":"<direct answer if no tool is needed>"}.`;
        const routerInput: BotHistoryTurn[] = [
          { role: 'user', content: latestUserText || 'List what you can help with.' },
        ];
        const decisionRaw =
          input.mcpRouterProvider === 'openai'
            ? (
                await nativeOpenAiChat({
                  apiKey: routerKey,
                  model: input.mcpRouterModel || 'gpt-4o-mini',
                  systemPrompt: routerSystem,
                  messages: routerInput,
                })
              ).text
            : (
                await nativeGeminiChat({
                  apiKey: routerKey,
                  model: input.mcpRouterModel || 'gemini-helium',
                  systemPrompt: routerSystem,
                  messages: routerInput,
                })
              ).text;
        const cleanedJson = decisionRaw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
        let decision: any = null;
        try {
          decision = JSON.parse(cleanedJson);
        } catch {
          decision = null;
        }
        if (decision?.action === 'call' && typeof decision.tool === 'string') {
          const matched = tools.find((t) => t.name === decision.tool);
          if (matched) {
            const called = await nativeMcpRpcCall(
              endpoint,
              'tools/call',
              {
                name: matched.name,
                arguments:
                  decision.arguments && typeof decision.arguments === 'object'
                    ? decision.arguments
                    : {},
              },
              3,
              apiKey || undefined,
              sessionId
            );
            const toolOutput = formatMcpOutput(called.result);
            const summaryPrompt = `Tool "${matched.name}" returned:\n${toolOutput}\n\nAnswer the user concisely based on this output.`;
            const summarized =
              input.mcpRouterProvider === 'openai'
                ? await nativeOpenAiChat({
                    apiKey: routerKey,
                    model: input.mcpRouterModel || 'gpt-4o-mini',
                    systemPrompt: input.systemPrompt,
                    messages: [
                      { role: 'user', content: latestUserText },
                      { role: 'assistant', content: `Called tool ${matched.name}` },
                      { role: 'user', content: summaryPrompt },
                    ],
                  })
                : await nativeGeminiChat({
                    apiKey: routerKey,
                    model: input.mcpRouterModel || 'gemini-helium',
                    systemPrompt: input.systemPrompt,
                    messages: [
                      { role: 'user', content: latestUserText },
                      { role: 'assistant', content: `Called tool ${matched.name}` },
                      { role: 'user', content: summaryPrompt },
                    ],
                  });
            return {
              text: summarized.text,
              model: summarized.model,
              toolName: matched.name,
              tools,
            };
          }
        }
        if (decision?.action === 'reply' && typeof decision.text === 'string') {
          return { text: decision.text.slice(0, 4000), tools };
        }
      }
      const chatTool = tools.find((t) =>
        /^(chat|ask|query|prompt|message|search|answer)$/i.test(t.name)
      );
      if (chatTool && latestUserText && !/^\/tools\b/i.test(latestUserText)) {
        const props = (chatTool.inputSchema as any)?.properties || {};
        const firstKey =
          Object.keys(props).find((k) =>
            /^(query|message|prompt|question|text|input|q)$/i.test(k)
          ) || Object.keys(props)[0];
        const args = firstKey ? { [firstKey]: latestUserText } : {};
        const called = await nativeMcpRpcCall(
          endpoint,
          'tools/call',
          { name: chatTool.name, arguments: args },
          3,
          apiKey || undefined,
          sessionId
        );
        return { text: formatMcpOutput(called.result), toolName: chatTool.name, tools };
      }
      return {
        text: [
          `Connected to ${serverName || endpoint} (${tools.length} ${tools.length === 1 ? 'tool' : 'tools'}):`,
          ...tools.map((t) => `• ${t.name}${t.description ? ` — ${t.description}` : ''}`),
          '',
          'Tip: Tap a tool below the composer or type /call <tool> {"key":"value"} to run it.',
        ].join('\n'),
        tools,
      };
    }
    throw new Error('Unsupported bot provider.');
  }

  const res = await fetch('./api/bot/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {};
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : `Bot request failed (HTTP ${res.status}).`
    );
  }
  return {
    text: String(data?.text || ''),
    model: typeof data?.model === 'string' ? data.model : undefined,
    toolName: typeof data?.toolName === 'string' ? data.toolName : undefined,
    tools: Array.isArray(data?.tools) ? data.tools : undefined,
  };
}
