import { describe, it, expect } from 'vitest';
import {
  computeRadialSeatPositions,
  computePointerSpinTarget,
  getSeatIndexForRotation,
  selectNextPointerWinner,
} from '@/lib/games/bottleSpinMath';
import { getCanonicalPromptKey } from '@/lib/questions/cleanPrompt';
import { QuestionEngine } from '@/lib/questions/engine';
import { ALL_QUESTIONS } from '@/lib/questions/database';

describe('Truth or Dare Bottle & Arrow Spin Math', () => {
  it('places player 0 at 12 o’clock top and distributes 2..12 players evenly in bounds', () => {
    for (let count = 2; count <= 12; count++) {
      const seats = computeRadialSeatPositions(count);
      expect(seats).toHaveLength(count);
      expect(seats[0].angleDeg).toBe(0);
      expect(seats[0].xPercent).toBe(50);
      expect(seats[0].yPercent).toBeLessThan(20);

      for (const seat of seats) {
        expect(seat.xPercent).toBeGreaterThan(5);
        expect(seat.xPercent).toBeLessThan(95);
        expect(seat.yPercent).toBeGreaterThan(5);
        expect(seat.yPercent).toBeLessThan(95);
      }
    }
  });

  it('aligns clockwise targetRotation precisely to the selected player seat across 2..12 players', () => {
    const startRotations = [0, 38, 185, 742, 1980];
    for (let count = 2; count <= 12; count++) {
      for (const startRot of startRotations) {
        for (let targetIdx = 0; targetIdx < count; targetIdx++) {
          const result = computePointerSpinTarget({
            currentRotation: startRot,
            targetIndex: targetIdx,
            playerCount: count,
            randomFn: () => 0.35,
          });
          expect(result.targetRotation).toBeGreaterThan(startRot + 360 * 5);
          expect(getSeatIndexForRotation(result.targetRotation, count)).toBe(targetIdx);
        }
      }
    }
  });

  it('prevents consecutive repeat selection when 3 or more players are seated', () => {
    for (let count = 3; count <= 12; count++) {
      for (let last = 0; last < count; last++) {
        for (let step = 0; step < 10; step++) {
          const next = selectNextPointerWinner(count, last, () => step / 10);
          expect(next).toBeGreaterThanOrEqual(0);
          expect(next).toBeLessThan(count);
          expect(next).not.toBe(last);
        }
      }
    }
  });
});

describe('Truth or Dare Session No-Repeat & Error-Free Question Guarantees', () => {
  it('excludes synthetic prefix/numbering clones of already drawn prompts in the same session', () => {
    const engine = new QuestionEngine();
    const drawnIds: string[] = [];
    const seenCanonical = new Set<string>();

    // Draw 80 consecutive EN Classic Party truths and verify zero canonical repeats
    for (let i = 0; i < 80; i++) {
      const res = engine.drawNextCard({
        gameId: 'truth-or-dare',
        categoryId: 'classic-party',
        type: 'truth',
        language: 'en',
        drawnCardIds: drawnIds,
        allowCycleRestart: false,
      });

      expect(res.isExhausted).toBe(false);
      expect(res.card).not.toBeNull();

      const key = getCanonicalPromptKey(res.card!.prompt);
      expect(seenCanonical.has(key)).toBe(false);
      seenCanonical.add(key);
      drawnIds.push(res.card!.id);
    }

    expect(seenCanonical.size).toBe(80);
  });

  it('contains zero known Truth prefixes on Dare cards, repeated dramatic typo, or Spanish accent typo in PT', () => {
    const enDares = ALL_QUESTIONS.filter(
      (q) =>
        (q.game_type || 'truth-or-dare') === 'truth-or-dare' &&
        (q.language_code || 'en') === 'en' &&
        q.question_type === 'dare'
    );
    for (const q of enDares) {
      expect(q.prompt).not.toMatch(/^(Be completely honest|Tell the truth):/i);
      expect(q.prompt).not.toMatch(/\bdramatic dramatic\b/i);
      expect(q.prompt).not.toMatch(/Cat Pajamas Inc\.'$/);
    }

    const ptToD = ALL_QUESTIONS.filter(
      (q) => (q.game_type || 'truth-or-dare') === 'truth-or-dare' && q.language_code === 'pt'
    );
    for (const q of ptToD) {
      expect(q.prompt).not.toContain('Desafío #');
    }
  });
});
