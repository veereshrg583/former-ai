import {
  AssistantActionCommand,
  AssistantCardItem,
  AssistantLanguage,
  GeminiConnectionStatus,
  SourceCitationItem,
} from '@/context/AssistantContext';
import { COMMODITIES, MARKETS, NAV_ITEMS } from '@/data/demoData';
import { Commodity, HorizonDays, Market, NavPageId } from '@/types/market';
import { API_BASE_URL } from './apiClient';

const BACKEND_BASE_URL = API_BASE_URL;

export interface BackendHealthResponse {
  status: string;
  gemini_connected: boolean;
  rag_ready: boolean;
  indexed_chunks: number;
  model: string | null;
  message: string;
}

export interface ChatRequestPayload {
  message: string;
  language: AssistantLanguage;
  history: { role: 'user' | 'assistant'; content: string }[];
  dashboard_context: Record<string, unknown>;
}

export interface StreamEvent {
  type: 'token' | 'citations' | 'actions' | 'cards' | 'meta' | 'error' | 'done';
  content?: string;
  citations?: SourceCitationItem[];
  actions?: AssistantActionCommand[];
  cards?: AssistantCardItem[];
  gemini_connected?: boolean;
  data_badge?: string;
}

export async function checkAiHealth(): Promise<{
  status: GeminiConnectionStatus;
  detail: string;
}> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${BACKEND_BASE_URL}/api/ai/health`, {
      credentials: 'include',
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        status: 'offline',
        detail: `AI backend returned HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as BackendHealthResponse;
    return {
      status: data.gemini_connected ? 'connected' : 'not_configured',
      detail: data.message,
    };
  } catch {
    return {
      status: 'offline',
      detail: 'FastAPI AI backend is not running on port 8000.',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function streamAssistantChat(
  payload: ChatRequestPayload,
  onEvent: (ev: StreamEvent) => void,
  signal: AbortSignal
): Promise<void> {
  const res = await fetch(`${BACKEND_BASE_URL}/api/ai/chat/stream`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`AI backend error (HTTP ${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const jsonStr = line.startsWith('data:') ? line.slice(5).trim() : line;
      if (!jsonStr || jsonStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(jsonStr) as StreamEvent;
        onEvent(parsed);
      } catch {
        // Ignore partial lines
      }
    }
  }
}

/**
 * Controlled allowlist parser for safe client-side navigation commands.
 * Never executes arbitrary generated code.
 */
export function parseSafeNavigationIntent(
  text: string
): AssistantActionCommand[] {
  const q = text.toLowerCase();
  const actions: AssistantActionCommand[] = [];

  const pageMatchers: { keywords: string[]; page: NavPageId }[] = [
    { keywords: ['overview', 'dashboard', 'home'], page: 'overview' },
    { keywords: ['data management', 'upload', 'csv'], page: 'data-management' },
    {
      keywords: ['price forecasting', 'forecast page', 'open forecast'],
      page: 'price-forecasting',
    },
    {
      keywords: ['supply-demand', 'supply demand', 'supply and demand'],
      page: 'supply-demand',
    },
    {
      keywords: ['market recommendation', 'compare markets', 'best market'],
      page: 'market-recommendation',
    },
    {
      keywords: ['what-if', 'simulation', 'simulate'],
      page: 'what-if',
    },
  ];

  for (const matcher of pageMatchers) {
    if (
      matcher.keywords.some((kw) => q.includes(kw)) &&
      (q.includes('open') ||
        q.includes('go to') ||
        q.includes('show') ||
        q.includes('switch') ||
        q.includes('navigate'))
    ) {
      actions.push({ type: 'navigate', payload: { page: matcher.page } });
      break;
    }
  }

  for (const c of COMMODITIES) {
    if (
      q.includes(c.toLowerCase()) &&
      (q.includes('show') ||
        q.includes('select') ||
        q.includes('switch') ||
        q.includes('open'))
    ) {
      actions.push({ type: 'set_commodity', payload: { commodity: c } });
      break;
    }
  }

  for (const m of MARKETS) {
    if (
      q.includes(m.toLowerCase()) &&
      (q.includes('select') ||
        q.includes('switch') ||
        q.includes('open') ||
        q.includes('show'))
    ) {
      actions.push({ type: 'set_market', payload: { market: m } });
      break;
    }
  }

  if (q.includes('horizon') || q.includes('days') || q.includes('day')) {
    if (q.includes('3') || q.includes('three')) {
      actions.push({ type: 'set_horizon', payload: { horizon: 3 } });
    } else if (q.includes('5') || q.includes('five')) {
      actions.push({ type: 'set_horizon', payload: { horizon: 5 } });
    } else if (q.includes('7') || q.includes('seven')) {
      actions.push({ type: 'set_horizon', payload: { horizon: 7 } });
    }
  }

  return actions;
}

export function validateActionCommand(
  cmd: AssistantActionCommand
): AssistantActionCommand | null {
  if (cmd.type === 'navigate') {
    const page = String(cmd.payload.page ?? '');
    if (NAV_ITEMS.some((n) => n.id === page)) {
      return { type: 'navigate', payload: { page: page as NavPageId } };
    }
    return null;
  }
  if (cmd.type === 'set_commodity') {
    const c = String(cmd.payload.commodity ?? '');
    if (COMMODITIES.includes(c as Commodity)) {
      return { type: 'set_commodity', payload: { commodity: c as Commodity } };
    }
    return null;
  }
  if (cmd.type === 'set_market') {
    const m = String(cmd.payload.market ?? '');
    if (MARKETS.includes(m as Market)) {
      return { type: 'set_market', payload: { market: m as Market } };
    }
    return null;
  }
  if (cmd.type === 'set_horizon') {
    const h = Number(cmd.payload.horizon);
    if (h === 3 || h === 5 || h === 7) {
      return { type: 'set_horizon', payload: { horizon: h as HorizonDays } };
    }
    return null;
  }
  if (cmd.type === 'set_simulation') {
    const arr = Number(cmd.payload.arrivalsDeltaPct);
    const dem = Number(cmd.payload.demandDeltaPct);
    if (Number.isFinite(arr) && Number.isFinite(dem)) {
      return {
        type: 'set_simulation',
        payload: {
          arrivalsDeltaPct: Math.max(-50, Math.min(100, Math.round(arr))),
          demandDeltaPct: Math.max(-50, Math.min(100, Math.round(dem))),
        },
      };
    }
    return null;
  }
  return null;
}
