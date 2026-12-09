import { useEffect, useRef, useState } from 'react';
import { interpretVoice, type VoiceIntent } from '../input/voice';
import { director, gameStore, sceneStore, useScene } from '../runtime';
import { requestHint } from './actions';

/** The bits of the Web Speech API used here (prefixed as webkitSpeechRecognition in Chrome). */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const speechSupported = () => ctor() !== null;

/** Carry out what was heard. Returns a short line of feedback. */
export function actOnVoice(alts: string[]): string {
  const g = gameStore.getState();
  const s = sceneStore.getState();
  let intent: VoiceIntent = interpretVoice(alts, g.fen);
  // with a piece picked up, a bare square means "move it there"
  if (s.selected && intent.kind !== 'command') {
    const sel = interpretVoice(alts.map((a) => `${s.selected} ${a}`), g.fen);
    if (sel.kind === 'move') intent = sel;
  }
  switch (intent.kind) {
    case 'command':
      switch (intent.command) {
        case 'undo':
          return g.undo() ? 'Move taken back' : 'Nothing to undo';
        case 'hint':
          void requestHint();
          return 'Looking for a good move…';
        case 'skip':
          director.skipCurrent();
          return 'Skipped';
        case 'cancel':
          s.select(null);
          s.setLesson(null);
          s.setHint(null);
          return 'Cancelled';
      }
      return '';
    case 'move':
      if (g.result) return 'The game is over';
      if (!g.isHumanTurn()) return 'Wait for your turn';
      s.select(null);
      return g.tryMove(intent.move) ? intent.san : `Can't play ${intent.san} now`;
    case 'ambiguous':
      return `Which one? ${intent.options.join(' or ')}`;
    case 'illegal':
      return 'That move isn’t possible';
    case 'unknown':
      return 'Didn’t catch a move';
  }
}

/**
 * Voice commands, when switched on in the settings: listens continuously while the game
 * screen is up and shows what it heard and did.
 */
export function VoiceControl() {
  const enabled = useScene((s) => s.settings.voiceCommands);
  const screen = useScene((s) => s.screen);
  const [heard, setHeard] = useState<{ text: string; reply: string } | null>(null);
  const [status, setStatus] = useState<'off' | 'listening' | 'error'>('off');
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = enabled && screen === 'game' && speechSupported();

  useEffect(() => {
    if (!active) {
      setStatus('off');
      return;
    }
    const Ctor = ctor()!;
    let stopped = false;
    let rec: Recognition | null = null;
    const startOne = () => {
      if (stopped) return;
      rec = new Ctor();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = false;
      rec.maxAlternatives = 4;
      rec.onresult = (e) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]!;
          if (!r.isFinal) continue;
          const alts = Array.from({ length: r.length }, (_, k) => r[k]!.transcript.trim());
          const reply = actOnVoice(alts);
          setHeard({ text: alts[0] ?? '', reply });
          if (clearTimer.current) clearTimeout(clearTimer.current);
          clearTimer.current = setTimeout(() => setHeard(null), 4000);
        }
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          stopped = true;
          setStatus('error');
          setHeard({ text: '', reply: 'Microphone access was blocked' });
        }
      };
      // recognition times out after a while of silence: keep listening
      rec.onend = () => {
        if (!stopped) setTimeout(startOne, 250);
      };
      try {
        rec.start();
        setStatus('listening');
      } catch {
        setStatus('error');
      }
    };
    startOne();
    return () => {
      stopped = true;
      rec?.abort();
    };
  }, [active]);

  if (!active && !(enabled && status === 'error')) return null;
  return (
    <div className={`voice ${status}`} data-testid="voice">
      <span className="mic">🎙</span>
      {heard ? (
        <span>
          {heard.text && <i>“{heard.text}”</i>} {heard.reply}
        </span>
      ) : (
        <span>{status === 'listening' ? 'Listening… say “knight to f3”' : 'Voice commands unavailable'}</span>
      )}
    </div>
  );
}
