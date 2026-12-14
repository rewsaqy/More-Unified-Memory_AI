import { spawn } from 'node:child_process';

/**
 * Wraps `text` in an OSC 8 terminal hyperlink so it is clickable in modern
 * terminals (iTerm2, Windows Terminal, GNOME/VTE, kitty, WezTerm, VS Code...).
 * Falls back to plain text when hyperlinks are not supported.
 */
export function hyperlink(text: string, url: string, enabled = supportsHyperlinks()): string {
  if (!enabled) return text;
  return `\u001b]8;;${url}\u001b\\${text}\u001b]8;;\u001b\\`;
}

export function supportsHyperlinks(stream: NodeJS.WriteStream = process.stdout): boolean {
  if (process.env.MUM_NO_HYPERLINKS === '1' || process.env.CI) return false;
  if (process.env.FORCE_HYPERLINK === '1') return true;
  return Boolean(stream.isTTY) && process.env.TERM !== 'dumb';
}

export function color(code: number, text: string, enabled = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR): string {
  return enabled ? `\u001b[${code}m${text}\u001b[0m` : text;
}

/** Opens `url` in the default browser. Never throws; returns false when it cannot try. */
export function openBrowser(url: string): boolean {
  let command: string;
  let args: string[];
  if (process.platform === 'darwin') {
    command = 'open';
    args = [url];
  } else if (process.platform === 'win32') {
    command = 'cmd';
    // The empty "" is the window title expected by `start`.
    args = ['/c', 'start', '""', url.replace(/&/g, '^&')];
  } else {
    if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return false;
    command = 'xdg-open';
    args = [url];
  }
  try {
    const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
}
