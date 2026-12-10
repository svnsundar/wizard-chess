import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, createSceneStore } from './sceneStore';

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('settings', () => {
  it('aims for 60 fps by default and accepts 15, 30 or 60', () => {
    const store = createSceneStore(memory());
    expect(store.getState().settings.targetFps).toBe(60);
    store.getState().updateSettings({ targetFps: 15 });
    expect(store.getState().settings.targetFps).toBe(15);
    store.getState().updateSettings({ targetFps: 45 as never });
    expect(store.getState().settings.targetFps).toBe(DEFAULT_SETTINGS.targetFps);
  });

  it('restores a saved target and repairs a bad one', () => {
    expect(createSceneStore(memory({ 'wizard-chess:settings:v1': JSON.stringify({ targetFps: 30 }) })).getState().settings.targetFps).toBe(30);
    expect(createSceneStore(memory({ 'wizard-chess:settings:v1': JSON.stringify({ targetFps: 'fast' }) })).getState().settings.targetFps).toBe(60);
  });

  it('uses the model files by default and can switch to the built-in statues', () => {
    const store = createSceneStore(memory());
    expect(store.getState().settings.pieceSet).toBe('models');
    store.getState().updateSettings({ pieceSet: 'builtin' });
    expect(store.getState().settings.pieceSet).toBe('builtin');
    store.getState().updateSettings({ pieceSet: 'plastic' as never });
    expect(store.getState().settings.pieceSet).toBe('models');
  });

  it('piece detail is standard by default and can be light or full', () => {
    const store = createSceneStore(memory());
    expect(store.getState().settings.pieceDetail).toBe('standard');
    store.getState().updateSettings({ pieceDetail: 'full' });
    expect(store.getState().settings.pieceDetail).toBe('full');
    store.getState().updateSettings({ pieceDetail: 'light' });
    expect(store.getState().settings.pieceDetail).toBe('light');
    store.getState().updateSettings({ pieceDetail: 'ultra' as never });
    expect(store.getState().settings.pieceDetail).toBe('standard');
  });
});
