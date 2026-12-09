import { describe, expect, it } from 'vitest';
import { START_FEN } from '../engine/GameController';
import { interpretVoice } from './voice';

const move = (heard: string | string[], fen = START_FEN) => {
  const r = interpretVoice(heard, fen);
  return r.kind === 'move' ? r.san : r.kind;
};

describe('voice commands', () => {
  it('understands piece-to-square moves, spoken several ways', () => {
    expect(move('knight to f3')).toBe('Nf3');
    expect(move('Knight to F 3')).toBe('Nf3');
    expect(move('night to eff three')).toBe('Nf3');
    expect(move('knight f3')).toBe('Nf3');
    expect(move('Nf3')).toBe('Nf3');
  });

  it('treats a bare square as a pawn move, like notation', () => {
    expect(move('e4')).toBe('e4');
    expect(move('pawn to e four')).toBe('e4');
    expect(move('d 4')).toBe('d4');
    expect(move('see for')).toBe('c4');
  });

  it('uses from-square when given', () => {
    expect(move('g1 to f3')).toBe('Nf3');
  });

  it('handles captures, including naming the victim', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(move('pawn takes d5', fen)).toBe('exd5');
    expect(move('e takes d5', fen)).toBe('exd5');
    expect(move('pawn takes pawn', fen)).toBe('exd5');
  });

  it('reports ambiguity instead of guessing', () => {
    // both knights can reach d2
    const fen = 'rnbqkbnr/pppppppp/8/8/3P4/5N2/PPP1PPPP/RN1QKB1R w KQkq - 0 1';
    const r = interpretVoice('knight to d2', fen);
    expect(r.kind).toBe('ambiguous');
    if (r.kind === 'ambiguous') expect(r.options.sort()).toEqual(['Nbd2', 'Nfd2']);
    expect(move('knight b1 to d2', fen)).toBe('Nbd2');
  });

  it('castles both ways', () => {
    const fen = 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1';
    expect(move('castle kingside', fen)).toBe('O-O');
    expect(move('castle queen side', fen)).toBe('O-O-O');
    expect(interpretVoice('castle', fen).kind).toBe('ambiguous');
    expect(move('castle short', fen)).toBe('O-O');
  });

  it('promotes to a queen unless told otherwise', () => {
    const fen = '8/P6k/8/8/8/8/7K/8 w - - 0 1';
    expect(move('a8', fen)).toBe('a8=Q');
    expect(move('pawn to a8 promote to knight', fen)).toBe('a8=N');
    expect(move('a8 knight', fen)).toBe('a8=N');
  });

  it('recognises commands', () => {
    expect(interpretVoice('undo', START_FEN)).toEqual({ kind: 'command', command: 'undo' });
    expect(interpretVoice('take it back', START_FEN)).toEqual({ kind: 'command', command: 'undo' });
    expect(interpretVoice('give me a hint', START_FEN)).toEqual({ kind: 'command', command: 'hint' });
    expect(interpretVoice('never mind', START_FEN)).toEqual({ kind: 'command', command: 'cancel' });
  });

  it('rejects illegal and unknown speech', () => {
    expect(interpretVoice('knight to e5', START_FEN).kind).toBe('illegal');
    expect(interpretVoice('hello there', START_FEN).kind).toBe('unknown');
  });

  it('tries each recogniser alternative in turn', () => {
    expect(move(['hello', 'knight to see three'])).toBe('Nc3');
  });
});
