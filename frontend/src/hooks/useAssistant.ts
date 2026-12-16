import { useCallback, useEffect, useRef } from 'react';
import {
  AssistantActionCommand,
  ChatMessageItem,
  useAssistantContext,
} from '@/context/AssistantContext';
import { useDashboardContext } from '@/hooks/useDashboardContext';
import {
  checkAiHealth,
  parseSafeNavigationIntent,
  streamAssistantChat,
  validateActionCommand,
} from '@/services/assistantService';
import { Commodity, HorizonDays, Market, NavPageId } from '@/types/market';
import { formatINR, formatSignedPct, formatSignedQuintals } from '@/utils/formatters';

export function useAssistant() {
  const {
    actions,
    language,
    messages,
    setMessages,
    isThinking,
    setIsThinking,
    geminiStatus,
    setGeminiStatus,
  } = useAssistantContext();

  const dashboardSnapshot = useDashboardContext();
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let mounted = true;
    void checkAiHealth().then((res) => {
      if (mounted) {
        setGeminiStatus(res.status);
      }
    });
    return () => {
      mounted = false;
    };
  }, [setGeminiStatus]);

  const executeAllowlistActions = useCallback(
    (commands: AssistantActionCommand[]): string[] => {
      const executed: string[] = [];
      for (const raw of commands) {
        const valid = validateActionCommand(raw);
        if (!valid) continue;
        if (valid.type === 'navigate') {
          const page = valid.payload.page as NavPageId;
          if (raw.payload && typeof raw.payload.draft === 'object' && raw.payload.draft !== null) {
            sessionStorage.setItem('agripulse_ai_request_draft', JSON.stringify(raw.payload.draft));
          }
          actions.onNavigate(page);
          executed.push(`Opened ${page}`);
        } else if (valid.type === 'set_commodity') {
          const c = valid.payload.commodity as Commodity;
          actions.onChangeCommodity(c);
          executed.push(`Selected ${c}`);
        } else if (valid.type === 'set_market') {
          const m = valid.payload.market as Market;
          actions.onChangeMarket(m);
          executed.push(`Selected ${m}`);
        } else if (valid.type === 'set_horizon') {
          const h = valid.payload.horizon as HorizonDays;
          actions.onChangeHorizon(h);
          executed.push(`Set ${h}-day horizon`);
        } else if (valid.type === 'set_simulation') {
          const arr = Number(valid.payload.arrivalsDeltaPct);
          const dem = Number(valid.payload.demandDeltaPct);
          actions.onChangeSimulation(arr, dem);
          executed.push(`Updated simulation (${arr}% / ${dem}%)`);
        }
      }
      return executed;
    },
    [actions]
  );

  const stopGeneration = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsThinking(false);
  }, [setIsThinking]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isThinking) return;

      const userMsg: ChatMessageItem = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      const assistantId = `a-${Date.now() + 1}`;
      const placeholderAssistant: ChatMessageItem = {
        id: assistantId,
        role: 'assistant',
        content: '',
        createdAt: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setMessages((prev) => [...prev, userMsg, placeholderAssistant]);
      setIsThinking(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutId = window.setTimeout(() => controller.abort(), 15000);

      // Apply safe client-side navigation intents if explicitly requested
      const localNavActions = parseSafeNavigationIntent(text);
      const localExecuted = executeAllowlistActions(localNavActions);

      try {
        let accumulated = '';
        await streamAssistantChat(
          {
            message: text,
            language,
            history: messages.slice(-6).map((m) => ({
              role: m.role,
              content: m.content,
            })),
            dashboard_context: dashboardSnapshot as unknown as Record<
              string,
              unknown
            >,
          },
          (ev) => {
            if (ev.type === 'token' && ev.content) {
              accumulated += ev.content;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: accumulated } : m
                )
              );
            } else if (ev.type === 'citations' && ev.citations) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, citations: ev.citations } : m
                )
              );
            } else if (ev.type === 'actions' && ev.actions) {
              const serverExecuted = executeAllowlistActions(ev.actions);
              if (serverExecuted.length > 0) {
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId
                      ? {
                          ...m,
                          actionsExecuted: [
                            ...(m.actionsExecuted ?? []),
                            ...serverExecuted,
                          ],
                        }
                      : m
                  )
                );
              }
            } else if (ev.type === 'cards' && ev.cards) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, cards: ev.cards } : m
                )
              );
            } else if (ev.type === 'meta') {
              if (typeof ev.gemini_connected === 'boolean') {
                setGeminiStatus(
                  ev.gemini_connected ? 'connected' : 'not_configured'
                );
              }
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        geminiConnected: ev.gemini_connected,
                        dataBadge: ev.data_badge,
                      }
                    : m
                )
              );
            }
          },
          controller.signal
        );
        window.clearTimeout(timeoutId);

        if (localExecuted.length > 0) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    actionsExecuted: [
                      ...(m.actionsExecuted ?? []),
                      ...localExecuted,
                    ],
                  }
                : m
            )
          );
        }
      } catch (err) {
        window.clearTimeout(timeoutId);
        if ((err as Error).name === 'AbortError') {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId && !m.content
                ? { ...m, content: 'Generation stopped.' }
                : m
            )
          );
        } else {
          setGeminiStatus('offline');
          const {
            commodity,
            market,
            modalPrice,
            predictedPrice,
            horizonDays,
            supplyDemand,
            recommendations,
          } = dashboardSnapshot;
          const best = recommendations[0];

          const fallbackBody = [
            '**Gemini AI Backend Not Connected** (`http://localhost:8000` unreachable).',
            'I cannot generate a Gemini AI response without the FastAPI + Gemini backend running, so here are the **verified deterministic calculations** for your current selection:',
            '',
            `- **${commodity} (${market}) Modal Price:** ${formatINR(modalPrice)} / quintal *(Illustrative Demo)*`,
            `- **${horizonDays}-Day Illustrative Forecast:** ${formatINR(predictedPrice)} / quintal`,
            `- **Supply-Demand Balance:** ${supplyDemand.status} (${formatSignedQuintals(supplyDemand.mismatch)}, ${formatSignedPct(supplyDemand.mismatchPct)})`,
            best
              ? `- **Top Net Market (10 q @ ₹4/t-km):** ${best.destination} (${formatINR(best.netRevenue)} net)`
              : '',
            '',
            'Start the FastAPI backend (`uvicorn main:app --reload`) with `GEMINI_API_KEY` in `backend/.env` for full Gemini + RAG answers.',
          ]
            .filter(Boolean)
            .join('\n');

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: fallbackBody,
                    error: true,
                    geminiConnected: false,
                    dataBadge: 'Deterministic Local Calculation (Gemini Offline)',
                    actionsExecuted:
                      localExecuted.length > 0 ? localExecuted : undefined,
                    citations: [
                      {
                        title: `${commodity} Market Dataset`,
                        commodity,
                        market,
                        date: '13 June',
                        dataType: 'Illustrative Demo',
                      },
                    ],
                  }
                : m
            )
          );
        }
      } finally {
        abortControllerRef.current = null;
        setIsThinking(false);
      }
    },
    [
      dashboardSnapshot,
      executeAllowlistActions,
      isThinking,
      language,
      messages,
      setGeminiStatus,
      setIsThinking,
      setMessages,
    ]
  );

  const retryLast = useCallback(() => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser) {
      void sendMessage(lastUser.content);
    }
  }, [messages, sendMessage]);

  return {
    messages,
    isThinking,
    geminiStatus,
    sendMessage,
    stopGeneration,
    retryLast,
  };
}
