import { describe, expect, it } from 'vitest';
import { dur } from '../SessionsPage';

describe('timeout do conntrack legível', () => {
  it('formata dias, horas, minutos e segundos', () => {
    expect(dur(389375)).toBe('4d 12h');
    expect(dur(7500)).toBe('2h 05m');
    expect(dur(73)).toBe('1m 13s');
    expect(dur(42)).toBe('42s');
  });
});
