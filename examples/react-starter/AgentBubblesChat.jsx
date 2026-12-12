'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createUseAgentBubbles } from './useAgentBubbles.mjs';

// Load Agent Bubbles styles once in your app entry (e.g. layout.tsx / main.jsx):
//   import 'agent-bubbles/theme.css';

const useBoundAgentBubbles = createUseAgentBubbles({ useEffect, useRef, useState });

/**
 * Drop-in React 18/19 & Next.js App Router chat container powered by Agent Bubbles.
 *
 * Tag child message bubbles and your input composer with `data-ab-role`:
 * - `<div data-ab-role="user">...</div>`
 * - `<article data-ab-role="assistant" data-ab-turn-persona="claude">...</article>`
 * - `<form data-ab-role="composer"><textarea /></form>`
 */
export function AgentBubblesChat({
  as: Tag = 'div',
  recipe,
  theme,
  preset,
  mode = 'auto',
  status = 'auto',
  model,
  persona,
  typingFx,
  mascot,
  scope,
  backdrop,
  zen,
  observe,
  effectRoot,
  builtinAvatars,
  target,
  className,
  style,
  onRecipeChange,
  children,
  ...rest
}) {
  const { containerRef, recipe: activeRecipe } = useBoundAgentBubbles({
    recipe,
    theme,
    preset,
    mode,
    status,
    model,
    persona,
    typingFx,
    mascot,
    scope,
    backdrop,
    zen,
    observe,
    effectRoot,
    builtinAvatars,
    target,
  });

  useEffect(() => {
    if (typeof onRecipeChange === 'function' && activeRecipe) {
      onRecipeChange(activeRecipe);
    }
  }, [activeRecipe, onRecipeChange]);

  const mergedStyle = {
    position: 'relative',
    isolation: 'isolate',
    boxSizing: 'border-box',
    ...style,
  };

  return (
    <Tag ref={containerRef} className={className} style={mergedStyle} {...rest}>
      {children}
    </Tag>
  );
}

export default AgentBubblesChat;
