import { Chess, type Move } from 'chess.js';
import type { MoveInput, PieceType, PromotionPiece, Square } from '../engine/types';

/**
 * Spoken commands: "knight to f3", "e4", "pawn takes d5", "bishop takes knight",
 * "castle kingside", "promote to queen", plus "undo", "hint", "skip" and "cancel".
 * Pure: turns what the speech recogniser heard into a legal move (via chess.js) or a
 * command, so it can be tested without a microphone.
 */
export type VoiceCommand = 'undo' | 'hint' | 'skip' | 'cancel';

export type VoiceIntent =
  | { kind: 'move'; move: MoveInput; san: string }
  | { kind: 'command'; command: VoiceCommand }
  | { kind: 'ambiguous'; options: string[] }
  | { kind: 'illegal'; heard: string }
  | { kind: 'unknown'; heard: string };

const PIECE_WORDS: Record<string, PieceType> = {
  pawn: 'p', pawns: 'p', pon: 'p', prawn: 'p', porn: 'p', paul: 'p',
  knight: 'n', knights: 'n', night: 'n', nights: 'n', nite: 'n', horse: 'n',
  bishop: 'b', bishops: 'b',
  rook: 'r', rooks: 'r', rock: 'r', brook: 'r', ruck: 'r', tower: 'r', castle: 'r',
  queen: 'q', queens: 'q',
  king: 'k', kings: 'k',
};

const FILE_WORDS: Record<string, string> = {
  a: 'a', ay: 'a', alpha: 'a', eh: 'a',
  b: 'b', be: 'b', bee: 'b', bravo: 'b',
  c: 'c', see: 'c', sea: 'c', charlie: 'c',
  d: 'd', dee: 'd', delta: 'd',
  e: 'e', ee: 'e', echo: 'e',
  f: 'f', ef: 'f', eff: 'f', foxtrot: 'f',
  g: 'g', gee: 'g', jee: 'g', golf: 'g',
  h: 'h', aitch: 'h', age: 'h', each: 'h', hotel: 'h',
};

const NUMBER_WORDS: Record<string, string> = {
  '1': '1', one: '1', won: '1',
  '2': '2', two: '2', to: '2', too: '2',
  '3': '3', three: '3', tree: '3',
  '4': '4', four: '4', for: '4', fore: '4',
  '5': '5', five: '5',
  '6': '6', six: '6', sicks: '6',
  '7': '7', seven: '7',
  '8': '8', eight: '8', ate: '8',
};

const CAPTURE_WORDS = new Set(['takes', 'take', 'captures', 'capture', 'x', 'times', 'eats', 'kills', 'attacks']);
const PROMOTE_WORDS = new Set(['promote', 'promotes', 'promoting', 'promotion', 'equals', 'becomes', 'into']);

const COMMANDS: [RegExp, VoiceCommand][] = [
  [/\b(undo|take (it )?back|takeback|go back)\b/, 'undo'],
  [/\b(hint|help( me)?|what should i (do|play))\b/, 'hint'],
  [/\b(skip|hurry( up)?|faster)\b/, 'skip'],
  [/\b(cancel|never ?mind|deselect|stop)\b/, 'cancel'],
];

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[-–]/g, ' ')
    .replace(/[^a-z0-9= ]/g, ' ')
    // "e4" -> "e4", "f 3" stays as two tokens; "knight2f3" style glue from recognisers
    .split(/\s+/)
    .filter(Boolean);
}

interface Parsed {
  squares: Square[];
  pieces: PieceType[];
  capture: boolean;
  promotion: PromotionPiece | null;
  castle: 'k' | 'q' | 'any' | null;
}

function parse(text: string): Parsed {
  const t = tokens(text);
  const squares: Square[] = [];
  const pieces: PieceType[] = [];
  let capture = false;
  let promotion: PromotionPiece | null = null;
  let castle: Parsed['castle'] = null;
  const joined = t.join(' ');
  if (/\b(castle|castles|castling|o o)\b/.test(joined) && !/\b(rook|tower)\b/.test(joined)) {
    if (/\b(king ?side|short|kings side|o o(?! o))\b/.test(joined) && !/\b(queen ?side|long|o o o)\b/.test(joined)) castle = 'k';
    else if (/\b(queen ?side|queens side|long|o o o)\b/.test(joined)) castle = 'q';
    else castle = 'any';
    return { squares, pieces, capture, promotion, castle };
  }
  for (let i = 0; i < t.length; i++) {
    const w = t[i]!;
    const glued = /^([a-h])([1-8])$/.exec(w);
    if (glued) {
      squares.push(w as Square);
      continue;
    }
    // "f three", "see four", "e 4"
    const f = FILE_WORDS[w];
    const n = t[i + 1] !== undefined ? NUMBER_WORDS[t[i + 1]!] : undefined;
    if (f && n) {
      squares.push(`${f}${n}` as Square);
      i++;
      continue;
    }
    // a recogniser sometimes hears "before" for "b4", "ate" etc.; handle the common glue words
    const glue = /^(be|bee|see|sea|dee|gee)(for|four|to|two|too|ate|eight|won|one|tree|three)$/.exec(w);
    if (glue) {
      squares.push(`${FILE_WORDS[glue[1]!]}${NUMBER_WORDS[glue[2]!]}` as Square);
      continue;
    }
    if (w === 'before') {
      squares.push('b4');
      continue;
    }
    if (CAPTURE_WORDS.has(w)) {
      capture = true;
      continue;
    }
    if (PROMOTE_WORDS.has(w) || w === '=') {
      const next = t.slice(i + 1).map((x) => PIECE_WORDS[x]).find(Boolean);
      if (next && next !== 'k' && next !== 'p') promotion = next;
      continue;
    }
    const p = PIECE_WORDS[w];
    // a piece named after the destination ("a8 knight") is what a pawn promotes to
    if (p && squares.length > 0 && !promotion && p !== 'k' && p !== 'p') promotion = p;
    else if (p) pieces.push(p);
  }
  return { squares, pieces, capture, promotion, castle };
}

/** Work out what was said, given the current position. Try each alternative in turn. */
export function interpretVoice(heard: string | string[], fen: string): VoiceIntent {
  const alts = (Array.isArray(heard) ? heard : [heard]).filter((h) => h.trim());
  let best: VoiceIntent | null = null;
  for (const text of alts) {
    const r = interpretOne(text, fen);
    if (r.kind === 'move' || r.kind === 'command') return r;
    // prefer the most informative failure
    if (!best || (best.kind === 'unknown' && r.kind !== 'unknown') || (best.kind === 'illegal' && r.kind === 'ambiguous')) best = r;
  }
  return best ?? { kind: 'unknown', heard: '' };
}

function interpretOne(text: string, fen: string): VoiceIntent {
  const lower = text.toLowerCase();
  const p = parse(text);
  const hasMoveWords = p.squares.length > 0 || p.castle !== null;
  if (!hasMoveWords) {
    for (const [re, command] of COMMANDS) if (re.test(lower)) return { kind: 'command', command };
  }
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return { kind: 'unknown', heard: text };
  }
  const legal = chess.moves({ verbose: true }) as Move[];

  // SAN typed or spoken letter by letter ("n f 3", "nf3")
  const compact = lower.replace(/[^a-h1-8nbrqkox=+#-]/g, '');
  const sanHit = legal.find((m) => m.san.toLowerCase().replace(/[+#]/g, '') === compact.replace(/[+#]/g, ''));
  if (sanHit && compact.length >= 2) return asMove(sanHit);

  let cands: Move[];
  if (p.castle) {
    cands = legal.filter((m) => (p.castle === 'k' ? m.san.startsWith('O-O') && !m.san.startsWith('O-O-O') : p.castle === 'q' ? m.san.startsWith('O-O-O') : m.san.startsWith('O-O')));
  } else if (p.squares.length === 0 && p.pieces.length >= 2 && p.capture) {
    // "bishop takes knight"
    cands = legal.filter((m) => m.piece === p.pieces[0] && m.captured === p.pieces[1]);
  } else if (p.squares.length === 0) {
    return { kind: 'unknown', heard: text };
  } else {
    const to = p.squares.at(-1)!;
    const from = p.squares.length >= 2 ? p.squares[0]! : null;
    cands = legal.filter((m) => m.to === to && (!from || m.from === from));
    if (p.pieces[0]) cands = cands.filter((m) => m.piece === p.pieces[0]);
    if (p.capture) cands = cands.filter((m) => m.captured || m.flags.includes('e'));
    // a captured piece named before the square ("queen takes knight on d5")
    if (p.capture && p.pieces.length >= 2) cands = cands.filter((m) => m.captured === p.pieces[1]);
    // nothing named and several pieces can go there: "e4" means the pawn, as in notation
    if (!p.pieces[0] && !from && new Set(cands.map((m) => m.piece)).size > 1) {
      const pawns = cands.filter((m) => m.piece === 'p');
      if (pawns.length) cands = pawns;
    }
  }
  if (p.promotion) cands = cands.filter((m) => !m.promotion || m.promotion === p.promotion);
  // promotion not named: a queen, as almost everyone wants
  if (cands.length > 1 && cands.every((m) => m.promotion)) {
    const q = cands.filter((m) => m.promotion === 'q');
    if (q.length) cands = q;
  }
  if (cands.length === 1) return asMove(cands[0]!);
  if (cands.length > 1) return { kind: 'ambiguous', options: cands.map((m) => m.san) };
  return { kind: 'illegal', heard: text };
}

function asMove(m: Move): VoiceIntent {
  const move: MoveInput = { from: m.from as Square, to: m.to as Square };
  if (m.promotion) move.promotion = m.promotion as PromotionPiece;
  return { kind: 'move', move, san: m.san };
}
