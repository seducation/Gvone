import { canUseNativeHttp, nativeHttpRequest } from '../capacitorHttp';
import { cleanApiKey } from '../clipboard';
import { isCapacitorNative } from '../notifications';
import { buildEditSystemPrompt, buildEditUserPrompt, buildGenerationSystemPrompt } from './prompts';
import { isAllowedSpacePatchFile, sanitizeManifest, validateSpaceFiles } from './security';
import {
  SPACE_FILE_NAMES,
  type SpaceCategory,
  type SpaceEditResult,
  type SpaceFileName,
  type SpaceFiles,
  type SpaceGenerationResult,
  type SpaceProvider,
} from './types';

const SPACE_KEY_LOCAL = 'gvone_space_ai_key_v1';
const SPACE_KEY_SESSION = 'gvone_space_ai_key_sess_v1';

export function saveSpaceAiKey(apiKey: string, remember: boolean): void {
  const cleaned = cleanApiKey(apiKey);
  try {
    if (!cleaned) {
      localStorage.removeItem(SPACE_KEY_LOCAL);
      sessionStorage.removeItem(SPACE_KEY_SESSION);
      return;
    }
    if (remember) {
      localStorage.setItem(SPACE_KEY_LOCAL, cleaned);
      sessionStorage.removeItem(SPACE_KEY_SESSION);
    } else {
      sessionStorage.setItem(SPACE_KEY_SESSION, cleaned);
      localStorage.removeItem(SPACE_KEY_LOCAL);
    }
  } catch {
    // Ignore storage failures
  }
}

export function loadSpaceAiKey(): string {
  try {
    return (
      sessionStorage.getItem(SPACE_KEY_SESSION) ||
      localStorage.getItem(SPACE_KEY_LOCAL) ||
      ''
    );
  } catch {
    return '';
  }
}

function parseJsonObjectFromModel(raw: string): Record<string, any> {
  const trimmed = raw.trim();
  const unfenced = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(unfenced);
  } catch {
    const start = unfenced.indexOf('{');
    const end = unfenced.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1));
    }
    throw new Error('AI did not return valid JSON app files. Try a clearer prompt.');
  }
}

function extractGeminiText(data: any): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  if (Array.isArray(data?.steps)) {
    const parts: string[] = [];
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    return parts.join('').trim();
  }
  return '';
}

async function callNativeAi(input: {
  provider: SpaceProvider;
  apiKey: string;
  model?: string;
  endpoint?: string;
  systemPrompt: string;
  userPrompt: string;
}): Promise<{ text: string; model?: string }> {
  if (!input.apiKey.trim()) {
    throw new Error(
      input.provider === 'openai'
        ? 'Add your OpenAI / Omniroute API key to generate Spaces in the APK.'
        : 'Add your Gemini API key to generate Spaces in the APK.'
    );
  }
  if (input.provider === 'gemini') {
    const model = input.model?.trim() || 'gemini-4-neon';
    const res = await nativeHttpRequest({
      url: 'https://generativelanguage.googleapis.com/v1beta/interactions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': input.apiKey.trim(),
      },
      data: {
        model,
        input: input.userPrompt,
        system_instruction: input.systemPrompt,
        store: false,
      },
      responseType: 'text',
      connectTimeout: 20000,
      readTimeout: 60000,
    });
    const parsed = JSON.parse(res.text || '{}');
    if (!res.ok) {
      throw new Error(parsed?.error?.message || `Gemini returned HTTP ${res.status}.`);
    }
    const text = extractGeminiText(parsed);
    if (!text) throw new Error('Gemini returned an empty response.');
    return { text, model };
  }

  const model = input.model?.trim() || 'gpt-4o-mini';
  const base = (input.endpoint?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(base)) {
    throw new Error('Enter a valid http:// or https:// base URL.');
  }
  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const res = await nativeHttpRequest({
    url,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${input.apiKey.trim()}`,
    },
    data: {
      model,
      messages: [
        { role: 'system', content: input.systemPrompt },
        { role: 'user', content: input.userPrompt },
      ],
    },
    responseType: 'text',
    connectTimeout: 20000,
    readTimeout: 60000,
  });
  const parsed = JSON.parse(res.text || '{}');
  if (!res.ok) {
    throw new Error(parsed?.error?.message || `API returned HTTP ${res.status}.`);
  }
  const text = String(parsed?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('Model returned an empty response.');
  return { text, model: String(parsed?.model || model) };
}

export async function generateSpaceWithAi(input: {
  prompt: string;
  spaceId: string;
  preferredName?: string;
  provider: SpaceProvider;
  apiKey?: string;
  model?: string;
  endpoint?: string;
}): Promise<SpaceGenerationResult> {
  const cleanPrompt = input.prompt.trim();
  if (!cleanPrompt) throw new Error('Describe the mini-app you want GVONE AI to build.');

  let rawText = '';
  let resolvedModel: string | undefined = input.model;

  if (isCapacitorNative() && canUseNativeHttp()) {
    const out = await callNativeAi({
      provider: input.provider,
      apiKey: input.apiKey || '',
      model: input.model,
      endpoint: input.endpoint,
      systemPrompt: buildGenerationSystemPrompt(),
      userPrompt: input.preferredName
        ? `App name: ${input.preferredName}\n\nRequest: ${cleanPrompt}`
        : cleanPrompt,
    });
    rawText = out.text;
    resolvedModel = out.model;
  } else {
    const res = await fetch('./api/spaces/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: cleanPrompt,
        preferredName: input.preferredName?.trim() || undefined,
        provider: input.provider,
        apiKey: input.apiKey?.trim() || undefined,
        model: input.model?.trim() || undefined,
        endpoint: input.endpoint?.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        typeof data?.error === 'string'
          ? data.error
          : `Space generation failed (HTTP ${res.status}).`
      );
    }
    rawText = String(data?.raw || '');
    resolvedModel = typeof data?.model === 'string' ? data.model : input.model;
  }

  const parsed = parseJsonObjectFromModel(rawText);
  const rawFiles = parsed?.files && typeof parsed.files === 'object' ? parsed.files : {};
  const fallbackName = (input.preferredName?.trim() || String(parsed?.name || 'AI Space')).slice(0, 64);
  const description = String(parsed?.description || cleanPrompt).slice(0, 220);
  const category = (
    ['notes', 'productivity', 'finance', 'study', 'utility', 'custom'].includes(parsed?.category)
      ? parsed.category
      : 'custom'
  ) as SpaceCategory;

  const rawManifest =
    typeof rawFiles['manifest.json'] === 'string'
      ? (() => {
          try {
            return JSON.parse(rawFiles['manifest.json']);
          } catch {
            return {};
          }
        })()
      : rawFiles['manifest.json'];

  const sanitizedManifest = sanitizeManifest(
    { ...rawManifest, id: input.spaceId, name: fallbackName, category, description },
    input.spaceId,
    fallbackName
  );

  const files: SpaceFiles = {
    'manifest.json': JSON.stringify(sanitizedManifest, null, 2),
    'index.html': String(rawFiles['index.html'] || '<div class="app"></div>'),
    'style.css': String(rawFiles['style.css'] || ''),
    'app.js': String(rawFiles['app.js'] || ''),
    'data-schema.json':
      typeof rawFiles['data-schema.json'] === 'string'
        ? rawFiles['data-schema.json']
        : JSON.stringify(rawFiles['data-schema.json'] || { keys: {} }, null, 2),
    'metadata.json': JSON.stringify(
      {
        title: fallbackName,
        description,
        category,
        author: 'GVONE AI',
        prompt: cleanPrompt,
        tags: [category],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ),
  };

  const validation = validateSpaceFiles(files, input.spaceId, fallbackName);
  if (!validation.valid) {
    throw new Error(`Generated app failed security validation: ${validation.errors[0]}`);
  }

  return {
    name: sanitizedManifest.name,
    description,
    category,
    specSummary: String(parsed?.specSummary || description).slice(0, 400),
    files,
    model: resolvedModel,
  };
}

export async function editSpaceWithAi(input: {
  instruction: string;
  currentFiles: SpaceFiles;
  dataKeys: string[];
  provider: SpaceProvider;
  apiKey?: string;
  model?: string;
  endpoint?: string;
}): Promise<SpaceEditResult> {
  const cleanInstruction = input.instruction.trim();
  if (!cleanInstruction) throw new Error('Describe the change you want to make.');

  let rawText = '';
  let resolvedModel: string | undefined = input.model;

  if (isCapacitorNative() && canUseNativeHttp()) {
    const out = await callNativeAi({
      provider: input.provider,
      apiKey: input.apiKey || '',
      model: input.model,
      endpoint: input.endpoint,
      systemPrompt: buildEditSystemPrompt(),
      userPrompt: buildEditUserPrompt(cleanInstruction, input.currentFiles, input.dataKeys),
    });
    rawText = out.text;
    resolvedModel = out.model;
  } else {
    const res = await fetch('./api/spaces/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instruction: cleanInstruction,
        files: input.currentFiles,
        dataKeys: input.dataKeys,
        provider: input.provider,
        apiKey: input.apiKey?.trim() || undefined,
        model: input.model?.trim() || undefined,
        endpoint: input.endpoint?.trim() || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(
        typeof data?.error === 'string' ? data.error : `Space edit failed (HTTP ${res.status}).`
      );
    }
    rawText = String(data?.raw || '');
    resolvedModel = typeof data?.model === 'string' ? data.model : input.model;
  }

  const parsed = parseJsonObjectFromModel(rawText);
  const rawPatches = parsed?.patches && typeof parsed.patches === 'object' ? parsed.patches : {};
  const patches: Partial<SpaceFiles> = {};
  const changedFiles: SpaceFileName[] = [];

  for (const key of Object.keys(rawPatches)) {
    if (!isAllowedSpacePatchFile(key)) continue;
    const val = rawPatches[key];
    if (typeof val === 'string' && val !== input.currentFiles[key]) {
      patches[key] = val;
      changedFiles.push(key);
    } else if (val && typeof val === 'object' && key.endsWith('.json')) {
      const serialized = JSON.stringify(val, null, 2);
      if (serialized !== input.currentFiles[key]) {
        patches[key] = serialized;
        changedFiles.push(key);
      }
    }
  }

  if (changedFiles.length === 0) {
    throw new Error('No file changes were produced for that request. Try being more specific.');
  }

  const merged: SpaceFiles = { ...input.currentFiles };
  for (const name of SPACE_FILE_NAMES) {
    if (patches[name] !== undefined) {
      merged[name] = patches[name]!;
    }
  }

  const validation = validateSpaceFiles(merged);
  if (!validation.valid) {
    throw new Error(`Patch failed validation: ${validation.errors[0]}`);
  }

  return {
    summary: String(parsed?.summary || 'Updated Space files.').slice(0, 320),
    versionNote: String(parsed?.versionNote || cleanInstruction.slice(0, 60)).slice(0, 80),
    changedFiles,
    patches,
    model: resolvedModel,
  };
}
