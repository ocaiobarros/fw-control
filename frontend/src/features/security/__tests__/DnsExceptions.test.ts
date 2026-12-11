import { describe, expect, it } from 'vitest';
import { makeId, parseDomains, validDomain } from '../DnsExceptionsPage';

describe('exceções de DNS — entrada', () => {
  it('normaliza nomes (minúsculas, sem ponto final, sem *.) e remove repetidos', () => {
    expect(parseDomains('Graph.Facebook.com.\n*.star.c10r.facebook.com, graph.facebook.com')).toEqual(['graph.facebook.com', 'star.c10r.facebook.com']);
  });
  it('valida nomes como o backend', () => {
    expect(validDomain('graph.facebook.com')).toBe(true);
    expect(validDomain('facebook')).toBe(false);
    expect(validDomain('bad name.com')).toBe(false);
    expect(validDomain('-x.com')).toBe(false);
    expect(validDomain('1.2.3.4')).toBe(false);
  });
  it('gera id estável [a-z0-9]{2,16} e único', () => {
    expect(makeId('Helena — WhatsApp', [])).toBe('helenawhatsa');
    expect(makeId('Helena — WhatsApp', ['helenawhatsa'])).toBe('helenawhatsa2');
    expect(makeId('—', [])).toMatch(/^[a-z0-9]{2,16}$/);
  });
});
