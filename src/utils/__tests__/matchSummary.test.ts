// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  computeMatchTitleId,
  buildCaseSharePayload,
  shareOrCopyCase,
} from '../matchSummary';

describe('matchSummary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('computeMatchTitleId', () => {
    it('returns paranoid when falseAccusations >= 2', () => {
      expect(
        computeMatchTitleId({
          winner: 'DETECTIVE',
          playerRole: 'DETECTIVE',
          turnCount: 6,
          falseAccusations: 2,
        })
      ).toBe('paranoid');
    });

    it('returns surgeon on fast clean victory (<= 10 turns, 0 false accusations)', () => {
      expect(
        computeMatchTitleId({
          winner: 'DETECTIVE',
          playerRole: 'DETECTIVE',
          mode: 'MANIAC_VS_OPERATIVE',
          turnCount: 8,
          falseAccusations: 0,
        })
      ).toBe('surgeon');
    });

    it('returns spy on SECRET_SERVICE victory when not fast surgical', () => {
      expect(
        computeMatchTitleId({
          winner: 'KILLER',
          playerRole: 'KILLER',
          mode: 'SECRET_SERVICE',
          turnCount: 14,
          falseAccusations: 0,
        })
      ).toBe('spy');
    });

    it('returns ghost on KILLER victory and hunter on DETECTIVE victory', () => {
      expect(
        computeMatchTitleId({
          winner: 'KILLER',
          playerRole: 'KILLER',
          mode: 'THIEF_HUNT',
          turnCount: 15,
        })
      ).toBe('ghost');

      expect(
        computeMatchTitleId({
          winner: 'DETECTIVE',
          playerRole: 'DETECTIVE',
          mode: 'MANIAC_VS_OPERATIVE',
          turnCount: 16,
        })
      ).toBe('hunter');
    });

    it('returns burned / bystander / skeptic on defeat', () => {
      expect(
        computeMatchTitleId({
          winner: 'DETECTIVE',
          playerRole: 'KILLER',
          turnCount: 12,
          falseAccusations: 0,
        })
      ).toBe('burned');

      expect(
        computeMatchTitleId({
          winner: 'KILLER',
          playerRole: 'DETECTIVE',
          turnCount: 12,
          falseAccusations: 0,
        })
      ).toBe('bystander');

      expect(
        computeMatchTitleId({
          winner: 'KILLER',
          playerRole: 'DETECTIVE',
          turnCount: 12,
          falseAccusations: 1,
        })
      ).toBe('skeptic');
    });
  });

  describe('buildCaseSharePayload', () => {
    it('builds compact spoiler-free RU card with mode, title, time, turns, and url', () => {
      const payload = buildCaseSharePayload({
        lang: 'ru',
        mode: 'MANIAC_VS_OPERATIVE',
        elapsedTime: '03:20',
        turnCount: 9,
        matchTitle: 'Хирург',
        titleLabel: 'Титул:',
        timeLabel: 'Время:',
        turnsLabel: 'Ходов:',
        url: 'https://example.com/detective-game/',
      });

      expect(payload.fullText).toContain('Под подозрением — ПОЧЕРК УБИЙЦЫ');
      expect(payload.fullText).toContain('Титул: Хирург');
      expect(payload.fullText).toContain('Время: 03:20 • Ходов: 9');
      expect(payload.fullText).toContain('https://example.com/detective-game/');
    });

    it('builds compact EN card without turns when turnCount is absent', () => {
      const payload = buildCaseSharePayload({
        lang: 'en',
        mode: 'THIEF_HUNT',
        elapsedTime: '04:10',
        matchTitle: 'Ghost',
        titleLabel: 'Title:',
        timeLabel: 'Time:',
        turnsLabel: 'Turns:',
        url: 'https://example.com/detective-game/',
      });

      expect(payload.fullText).toContain('Prime Suspect — Cordon');
      expect(payload.fullText).toContain('Title: Ghost');
      expect(payload.fullText).toContain('Time: 04:10');
      expect(payload.fullText).not.toContain('Turns:');
    });
  });

  describe('shareOrCopyCase', () => {
    const samplePayload = {
      title: 'Под подозрением',
      body: 'Под подозрением — ОЦЕПЛЕНИЕ\nТитул: Призрак',
      url: 'https://example.com/detective-game/',
      fullText: 'Под подозрением — ОЦЕПЛЕНИЕ\nТитул: Призрак\nhttps://example.com/detective-game/',
    };

    it('uses navigator.share when available', async () => {
      const shareMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', {
        value: shareMock,
        configurable: true,
      });

      const res = await shareOrCopyCase(samplePayload);
      expect(res).toBe('shared');
      expect(shareMock).toHaveBeenCalledWith({
        title: samplePayload.title,
        text: samplePayload.body,
        url: samplePayload.url,
      });
    });

    it('returns cancelled on AbortError without falling back to clipboard', async () => {
      const abortErr = new Error('User cancelled');
      abortErr.name = 'AbortError';
      const shareMock = vi.fn().mockRejectedValue(abortErr);
      const writeTextMock = vi.fn().mockResolvedValue(undefined);

      Object.defineProperty(navigator, 'share', { value: shareMock, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: writeTextMock },
        configurable: true,
      });

      const res = await shareOrCopyCase(samplePayload);
      expect(res).toBe('cancelled');
      expect(writeTextMock).not.toHaveBeenCalled();
    });

    it('falls back to clipboard when navigator.share is unavailable', async () => {
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: writeTextMock },
        configurable: true,
      });

      const res = await shareOrCopyCase(samplePayload);
      expect(res).toBe('copied');
      expect(writeTextMock).toHaveBeenCalledWith(samplePayload.fullText);
    });
  });
});
