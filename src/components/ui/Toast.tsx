"use client";

import React, { createContext, useContext, useState, useCallback, useMemo, useRef, useEffect } from "react";
import { CheckIcon, AlertCircleIcon, XIcon, ZapIcon } from "@/components/ui/icons";

export type ToastType = "success" | "error" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
  action?: ToastAction;
}

interface ToastContextType {
  showToast: (
    message: string,
    type?: ToastType,
    title?: string,
    duration?: number,
    action?: ToastAction
  ) => void;
  success: (
    message: string,
    title?: string,
    duration?: number,
    action?: ToastAction
  ) => void;
  error: (
    message: string,
    title?: string,
    duration?: number,
    action?: ToastAction
  ) => void;
  info: (
    message: string,
    title?: string,
    duration?: number,
    action?: ToastAction
  ) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

interface ToastCardProps {
  toast: ToastItem;
  onRemove: (id: string) => void;
}

const ToastCard: React.FC<ToastCardProps> = ({ toast, onRemove }) => {
  const duration = toast.duration ?? (toast.type === "error" ? 6000 : 4500);
  const [isPaused, setIsPaused] = useState(false);
  const remainingTimeRef = useRef(duration);
  const startTimeRef = useRef<number>(Date.now());
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  const startTimer = useCallback(() => {
    startTimeRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      onRemove(toast.id);
    }, remainingTimeRef.current);
  }, [toast.id, onRemove]);

  const pauseTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const elapsed = Date.now() - startTimeRef.current;
    remainingTimeRef.current = Math.max(0, remainingTimeRef.current - elapsed);
    setIsPaused(true);
  }, []);

  const resumeTimer = useCallback(() => {
    setIsPaused(false);
    if (remainingTimeRef.current > 0) {
      startTimer();
    } else {
      onRemove(toast.id);
    }
  }, [startTimer, onRemove, toast.id]);

  useEffect(() => {
    startTimer();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [startTimer]);

  const isSuccess = toast.type === "success";
  const isError = toast.type === "error";

  return (
    <div
      role="alert"
      className={`toast-item toast-${toast.type} ${isPaused ? "is-paused" : ""}`}
      onMouseEnter={pauseTimer}
      onMouseLeave={resumeTimer}
      style={{ "--toast-duration": `${duration}ms` } as React.CSSProperties}
    >
      <div className={`toast-icon-wrap toast-${toast.type}`}>
        {isSuccess ? (
          <CheckIcon size={14} />
        ) : isError ? (
          <AlertCircleIcon size={14} />
        ) : (
          <ZapIcon size={14} />
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0, paddingRight: 4 }}>
        {toast.title && <h4 className="toast-title truncate">{toast.title}</h4>}
        <p className="toast-message">{toast.message}</p>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onRemove(toast.id);
            }}
            className="mt-1.5 inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-mono font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35 transition-colors"
          >
            {toast.action.label}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={() => onRemove(toast.id)}
        className="toast-close-btn"
        aria-label="Close notification"
        title="Dismiss"
      >
        <XIcon size={13} />
      </button>

      {/* Countdown Progress Slider Bar */}
      <div className="toast-progress-track" aria-hidden="true">
        <div
          className={`toast-progress-bar toast-progress-${toast.type}`}
          style={{ animationPlayState: isPaused ? "paused" : "running" }}
        />
      </div>
    </div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      message: string,
      type: ToastType = "info",
      title?: string,
      duration?: number,
      action?: ToastAction
    ) => {
      setToasts((prev) => {
        // Prevent stacking identical duplicate toast messages on screen
        const isDuplicate = prev.some(
          (t) => t.message === message && t.type === type && t.title === title
        );
        if (isDuplicate) {
          return prev;
        }

        const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        const newToast: ToastItem = { id, type, title, message, duration, action };

        return [...prev.slice(-3), newToast]; // Keep at most 4 toasts
      });
    },
    []
  );

  const success = useCallback(
    (message: string, title?: string, duration?: number, action?: ToastAction) =>
      showToast(message, "success", title, duration, action),
    [showToast]
  );
  const error = useCallback(
    (message: string, title?: string, duration?: number, action?: ToastAction) =>
      showToast(message, "error", title, duration, action),
    [showToast]
  );
  const info = useCallback(
    (message: string, title?: string, duration?: number, action?: ToastAction) =>
      showToast(message, "info", title, duration, action),
    [showToast]
  );

  const value = useMemo(
    () => ({ showToast, success, error, info }),
    [showToast, success, error, info]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Toast Notification Container */}
      <div
        className="toast-container"
        aria-live="polite"
        role="region"
        aria-label="Notifications"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onRemove={removeToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextType {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
