'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useChat } from '@ai-sdk/react';
import {
  attachAiSdkChat,
  inferModelPersona,
  mapAiSdkStatus,
} from './aiSdkBridge.mjs';

// Load Agent Bubbles styles once in your app entry (e.g. app/layout.tsx or src/main.jsx):
//   import 'agent-bubbles/theme.css';

const MODEL_OPTIONS = [
  { id: 'anthropic/claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
  { id: 'openai/gpt-4o', label: 'GPT-4o' },
  { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
  { id: 'deepseek/deepseek-reasoner', label: 'DeepSeek R1' },
];

const THEME_OPTIONS = [
  { id: 'catppuccin-mocha', label: 'Catppuccin Mocha' },
  { id: 'tokyo-night-storm', label: 'Tokyo Night Storm' },
  { id: 'one-dark-pro', label: 'One Dark Pro' },
  { id: 'liquid-glass', label: 'Liquid Glass' },
];

function getMessageText(message) {
  if (typeof message?.content === 'string') return message.content;
  if (Array.isArray(message?.parts)) {
    return message.parts
      .filter((part) => part?.type === 'text' && typeof part.text === 'string')
      .map((part) => part.text)
      .join('');
  }
  return '';
}

/**
 * Copy-paste React / Next.js Client Component pairing Vercel AI SDK `useChat()`
 * with Agent Bubbles live mascot states, model-aware personas, and typing FX.
 */
export function ChatDemo({
  api = '/api/chat',
  initialTheme = 'catppuccin-mocha',
  initialModel = 'anthropic/claude-sonnet-4-5',
}) {
  const [theme, setTheme] = useState(initialTheme);
  const [mode, setMode] = useState('dark');
  const [model, setModel] = useState(initialModel);
  const [contrastLabel, setContrastLabel] = useState('WCAG AA');
  const [draft, setDraft] = useState('');

  const containerRef = useRef(null);
  const bridgeRef = useRef(null);

  const {
    messages,
    status = 'ready',
    error,
    input,
    handleInputChange,
    handleSubmit,
    sendMessage,
    stop,
    reload,
    regenerate,
  } = useChat({
    api,
    body: { model },
  });

  const activePersona = inferModelPersona(model);
  const engineStatus = mapAiSdkStatus(status);
  const isBusy = status === 'submitted' || status === 'streaming';

  // Mount Agent Bubbles once after hydration and clean up on unmount.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return undefined;

    const bridge = attachAiSdkChat(root, {
      theme,
      mode,
      model,
      status,
      mascot: 'builtin-svg',
      onContrast(report) {
        setContrastLabel(`WCAG ${report.grade} (${report.minRatio.toFixed(1)}:1)`);
      },
    });
    bridgeRef.current = bridge;

    return () => {
      bridge.destroy();
      bridgeRef.current = null;
    };
    // Mount once; reactive changes below flow through `bridge.sync(...)`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep live streaming status, persona routing, theme, and mode in sync.
  useEffect(() => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    bridgeRef.current?.sync({
      theme,
      mode,
      model,
      status,
      liveTurnId: lastAssistant?.id ?? null,
    });
  }, [theme, mode, model, status, messages]);

  const inputValue = typeof input === 'string' ? input : draft;

  function onComposerChange(event) {
    if (typeof handleInputChange === 'function') {
      handleInputChange(event);
    } else {
      setDraft(event.target.value);
    }
  }

  async function onComposerSubmit(event) {
    event.preventDefault();
    const text = inputValue.trim();
    if (!text || isBusy) return;

    if (typeof handleSubmit === 'function') {
      handleSubmit(event);
      return;
    }
    if (typeof sendMessage === 'function') {
      setDraft('');
      await sendMessage({ text });
    }
  }

  function onRetry() {
    if (typeof regenerate === 'function') regenerate();
    else if (typeof reload === 'function') reload();
  }

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <label>
            Theme{' '}
            <select value={theme} onChange={(e) => setTheme(e.target.value)}>
              {THEME_OPTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Model{' '}
            <select value={model} onChange={(e) => setModel(e.target.value)}>
              {MODEL_OPTIONS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            onClick={() => setMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
          >
            Mode: {mode}
          </button>
        </div>

        <div className="flex items-center gap-2" aria-live="polite">
          <span>SDK: {status}</span>
          <span>Engine: {engineStatus}</span>
          <span>Persona: {activePersona}</span>
          <span>{contrastLabel}</span>
        </div>
      </div>

      <div
        ref={containerRef}
        style={{ position: 'relative', isolation: 'isolate', boxSizing: 'border-box' }}
        className="flex min-h-96 flex-col gap-3 rounded-2xl p-5"
      >
        <div className="flex flex-1 flex-col gap-3">
          {messages.map((message, index) => {
            const isAssistant = message.role === 'assistant';
            const isLatest = index === messages.length - 1;
            const role = isAssistant ? 'assistant' : 'user';

            return (
              <article
                key={message.id}
                data-ab-role={role}
                data-ab-message-id={message.id}
                data-ab-turn-persona={isAssistant ? activePersona : undefined}
                data-ab-badge-host={isAssistant ? 'true' : undefined}
                data-ab-live-turn={isAssistant && isLatest && isBusy ? 'true' : undefined}
              >
                <p>{getMessageText(message)}</p>
              </article>
            );
          })}
        </div>

        {error ? (
          <div role="alert" className="flex items-center justify-between gap-2 text-sm">
            <span>Stream error: {error.message || 'Request failed'}</span>
            <button type="button" onClick={onRetry}>
              Retry
            </button>
          </div>
        ) : null}

        <form data-ab-role="composer" onSubmit={onComposerSubmit} className="mt-2 flex items-end gap-2">
          <textarea
            value={inputValue}
            onChange={onComposerChange}
            rows={2}
            aria-label="Prompt input"
            placeholder={`Ask ${activePersona} something...`}
            className="min-h-11 flex-1 resize-none bg-transparent outline-none"
          />
          {isBusy ? (
            <button type="button" onClick={() => stop?.()}>
              Stop
            </button>
          ) : (
            <button type="submit" disabled={!inputValue.trim()}>
              Send
            </button>
          )}
        </form>
      </div>
    </section>
  );
}

export default ChatDemo;
