import { invoke } from '@tauri-apps/api/core';

/**
 * Whether this is the phone build.
 *
 * Asked of Rust once, at startup, and kept: `is_mobile` answers from
 * `cfg(mobile)`, which is what was actually compiled in, rather than from a
 * user agent that a WebView can report however it likes. Until the answer
 * arrives, and in a browser with no Tauri at all, it is the laptop — the
 * program as it was before Phase 8.
 *
 * Module state rather than React state on purpose: the printing helpers that
 * read it are plain functions with no component to hold a hook.
 */
let mobile = false;

export async function detectPlatform(): Promise<boolean> {
  try {
    mobile = await invoke<boolean>('is_mobile');
  } catch {
    mobile = false;
  }
  return mobile;
}

/** The answer `detectPlatform` stored. False before it has run. */
export function isMobile(): boolean {
  return mobile;
}
