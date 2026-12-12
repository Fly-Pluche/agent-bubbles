import 'agent-bubbles/theme.css';

import { AgentBubblesProvider } from './AgentBubblesProvider';

export const metadata = {
  title: 'Agent Bubbles · Next.js 15 App Router Starter',
  description:
    'Hydration-safe Next.js App Router chat layout styled with Agent Bubbles Catppuccin Mocha.',
};

interface DemoMessage {
  id: string;
  role: 'user' | 'assistant';
  persona?: string;
  content: string;
}

const INITIAL_MESSAGES: readonly DemoMessage[] = [
  {
    id: 'msg-1',
    role: 'user',
    content: 'Set up Agent Bubbles in Next.js 15 App Router with zero hydration mismatches.',
  },
  {
    id: 'msg-2',
    role: 'assistant',
    persona: 'claude',
    content:
      'Catppuccin Mocha is active! This Server Component imports agent-bubbles/theme.css while AgentBubblesProvider mounts the engine strictly inside useEffect and cleans up on unmount.',
  },
];

export default function ChatPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          Agent Bubbles · Next.js 15 App Router
        </h1>
        <p className="text-sm opacity-75">
          Server Component shell + hydration-safe Client Provider using the{' '}
          <code>catppuccin-mocha</code> Developer Classic theme.
        </p>
      </header>

      <AgentBubblesProvider
        as="section"
        theme="catppuccin-mocha"
        mode="dark"
        model="Claude 3.7 Sonnet"
        status="idle"
        mascot="builtin-svg"
        className="flex flex-1 flex-col gap-4 rounded-2xl p-6"
      >
        <div className="flex flex-1 flex-col gap-3">
          {INITIAL_MESSAGES.map((message, index) => {
            const isAssistant = message.role === 'assistant';
            const isLatest = index === INITIAL_MESSAGES.length - 1;
            return (
              <article
                key={message.id}
                data-ab-role={message.role}
                data-ab-turn-persona={isAssistant ? message.persona : undefined}
                data-ab-badge-host={isAssistant ? 'true' : undefined}
                data-ab-live-turn={isAssistant && isLatest ? 'true' : undefined}
              >
                <p>{message.content}</p>
              </article>
            );
          })}
        </div>

        <form data-ab-role="composer" className="mt-2 flex items-end gap-2">
          <textarea
            aria-label="Chat message"
            rows={2}
            placeholder="Type to see Catppuccin Mocha caret sparkles..."
            className="min-h-11 flex-1 resize-none bg-transparent outline-none"
          />
          <button type="submit" aria-label="Send message">
            Send
          </button>
        </form>
      </AgentBubblesProvider>
    </main>
  );
}
