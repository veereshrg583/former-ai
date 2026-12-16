import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/i18n/LanguageContext';
import {
  Commodity,
  CsvPreviewResult,
  HorizonDays,
  Market,
  NavPageId,
} from '@/types/market';

export type AssistantLanguage = 'auto' | 'en' | 'kn' | 'hi' | 'hinglish';

export type GeminiConnectionStatus =
  | 'checking'
  | 'connected'
  | 'not_configured'
  | 'offline';

export interface SourceCitationItem {
  title: string;
  commodity?: string;
  market?: string;
  date?: string;
  dataType: string;
  snippet?: string;
}

export interface AssistantActionCommand {
  type:
    | 'navigate'
    | 'set_commodity'
    | 'set_market'
    | 'set_horizon'
    | 'set_simulation';
  payload: Record<string, string | number>;
}

export interface AssistantCardItem {
  card_type: 'request_draft' | 'offers' | 'listings' | 'deals';
  role?: 'farmer' | 'buyer';
  data?: Record<string, unknown>;
  items?: Array<Record<string, unknown>>;
}

export interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  citations?: SourceCitationItem[];
  cards?: AssistantCardItem[];
  dataBadge?: string;
  actionsExecuted?: string[];
  error?: boolean;
  geminiConnected?: boolean;
}

export interface DashboardSnapshot {
  activePage: NavPageId;
  commodity: Commodity;
  market: Market;
  horizonDays: HorizonDays;
  datasetId: string;
  datasetLabel: string;
  simulationArrivalsPct: number;
  simulationDemandPct: number;
  csvPreview: CsvPreviewResult | null;
  shareCsvWithAi: boolean;
}

export interface DashboardActions {
  onNavigate: (page: NavPageId) => void;
  onChangeCommodity: (c: Commodity) => void;
  onChangeMarket: (m: Market) => void;
  onChangeHorizon: (h: HorizonDays) => void;
  onChangeSimulation: (arrPct: number, demPct: number) => void;
  onSetCsvPreview: (preview: CsvPreviewResult | null) => void;
  onSetShareCsvWithAi: (share: boolean) => void;
}

interface AssistantContextValue {
  dashboard: DashboardSnapshot;
  actions: DashboardActions;
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isExpanded: boolean;
  setIsExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  isMinimized: boolean;
  setIsMinimized: React.Dispatch<React.SetStateAction<boolean>>;
  language: AssistantLanguage;
  setLanguage: React.Dispatch<React.SetStateAction<AssistantLanguage>>;
  messages: ChatMessageItem[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessageItem[]>>;
  isThinking: boolean;
  setIsThinking: React.Dispatch<React.SetStateAction<boolean>>;
  geminiStatus: GeminiConnectionStatus;
  setGeminiStatus: React.Dispatch<React.SetStateAction<GeminiConnectionStatus>>;
  autoStartVoice: boolean;
  setAutoStartVoice: React.Dispatch<React.SetStateAction<boolean>>;
  clearConversation: () => void;
}

const AssistantContext = createContext<AssistantContextValue | undefined>(
  undefined
);

export const AssistantProvider: React.FC<{
  dashboard: DashboardSnapshot;
  actions: DashboardActions;
  children: React.ReactNode;
}> = ({ dashboard, actions, children }) => {
  const { language: appLanguage } = useLanguage();
  const { user } = useAuth();
  const activeRole = user?.active_role;
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [language, setLanguage] = useState<AssistantLanguage>(appLanguage);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [geminiStatus, setGeminiStatus] =
    useState<GeminiConnectionStatus>('checking');
  const [autoStartVoice, setAutoStartVoice] = useState(false);

  useEffect(() => {
    setLanguage(appLanguage);
  }, [appLanguage]);

  // Reset assistant conversation when active marketplace role or user changes to prevent cross-role context leakage
  useEffect(() => {
    setMessages([]);
  }, [user?.user_id, activeRole]);

  const clearConversation = () => {
    setMessages([]);
  };

  return (
    <AssistantContext.Provider
      value={{
        dashboard,
        actions,
        isOpen,
        setIsOpen,
        isExpanded,
        setIsExpanded,
        isMinimized,
        setIsMinimized,
        language,
        setLanguage,
        messages,
        setMessages,
        isThinking,
        setIsThinking,
        geminiStatus,
        setGeminiStatus,
        autoStartVoice,
        setAutoStartVoice,
        clearConversation,
      }}
    >
      {children}
    </AssistantContext.Provider>
  );
};

export function useAssistantContext(): AssistantContextValue {
  const ctx = useContext(AssistantContext);
  if (!ctx) {
    throw new Error(
      'useAssistantContext must be used within an AssistantProvider'
    );
  }
  return ctx;
}
