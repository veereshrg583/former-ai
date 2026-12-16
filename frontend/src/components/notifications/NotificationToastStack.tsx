import React from 'react';
import { ArrowRight, BellRing, X } from 'lucide-react';
import { useNotifications } from '@/context/NotificationContext';
import { NavPageId } from '@/types/market';

interface NotificationToastStackProps {
  onNavigate: (page: NavPageId) => void;
}

export const NotificationToastStack: React.FC<NotificationToastStackProps> = ({ onNavigate }) => {
  const { liveToasts, dismissToast, markRead } = useNotifications();

  if (liveToasts.length === 0) return null;

  const handleOpen = (toastId: number, actionUrl: string) => {
    void markRead(toastId);
    const target = (actionUrl.replace(/^#/, '') || 'notifications') as NavPageId;
    onNavigate(target);
  };

  return (
    <div
      aria-live="polite"
      aria-label="Live marketplace notifications"
      className="fixed top-16 right-3 left-3 sm:left-auto sm:w-96 z-50 space-y-2 pointer-events-none"
    >
      {liveToasts.map((toast) => (
        <div
          key={toast.notification_id}
          data-testid={`live-toast-${toast.notification_id}`}
          className="pointer-events-auto rounded-2xl bg-[#143325] text-white border border-emerald-400/30 p-4 shadow-2xl space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-emerald-400/20 flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4 text-[#FFE2AD]" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-[#FFE2AD]">{toast.title}</div>
                <p className="text-[11px] text-emerald-50/90 mt-0.5 leading-snug">{toast.body}</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Dismiss toast"
              onClick={() => dismissToast(toast.notification_id)}
              className="p-1 rounded-full hover:bg-white/10 text-emerald-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => dismissToast(toast.notification_id)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-emerald-100 hover:bg-white/10 cursor-pointer"
            >
              Dismiss
            </button>
            <button
              type="button"
              onClick={() => handleOpen(toast.notification_id, toast.action_url)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#FFE2AD] text-[#103D29] text-[11px] font-bold hover:bg-[#ffd58a] cursor-pointer"
            >
              View Request <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
