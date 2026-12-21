import { createContext, type Context } from 'react';

const registry = ((globalThis as Record<string, unknown>).__zbContexts ??= new Map<string, Context<unknown>>()) as Map<string, Context<unknown>>;

/**
 * App-wide contexts must keep one identity even when their module is
 * re-executed by a hot update; otherwise providers hold the old context and
 * consumers read the new one, crashing with "must be used within a Provider".
 */
export function createStableContext<T>(key: string, defaultValue: T): Context<T> {
  const existing = registry.get(key);
  if (existing) return existing as Context<T>;
  const context = createContext<T>(defaultValue);
  context.displayName = key;
  registry.set(key, context as Context<unknown>);
  return context;
}
