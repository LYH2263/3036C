import { NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { UserWordsService } from './user-words.service';

function createMockWordEntry(overrides = {}) {
  return {
    id: 'word-1',
    word: 'hello',
    definition: 'a greeting',
    exampleSentence: 'Say hello.',
    phonetic: '/həˈloʊ/',
    createdAt: new Date(),
    ...overrides,
  };
}

function createMockProgress(overrides = {}) {
  return {
    id: 'progress-1',
    userId: 'user-1',
    wordEntryId: 'word-1',
    status: 'learning',
    easeFactor: 2.5,
    intervalDays: 1,
    nextReviewAt: new Date('2025-01-15T10:00:00Z'),
    lastReviewedAt: null,
    createdAt: new Date('2025-01-01T00:00:00Z'),
    wordEntry: createMockWordEntry(),
    ...overrides,
  };
}

function createMockPrisma() {
  const userWordProgress = {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
  };

  const userWordReviewEvent = {
    findUnique: vi.fn(),
    create: vi.fn(),
  };

  const wordEntry = {
    findUnique: vi.fn(),
  };

  const $transaction = vi.fn(async (callback: (tx: any) => Promise<any>) => {
    const tx = {
      userWordProgress: {
        update: vi.fn().mockImplementation((...args: any[]) => {
          return userWordProgress.update(...args);
        }),
      },
      userWordReviewEvent: {
        create: vi.fn().mockImplementation((...args: any[]) => {
          return userWordReviewEvent.create(...args);
        }),
      },
    };
    return callback(tx);
  });

  return {
    userWordProgress,
    userWordReviewEvent,
    wordEntry,
    $transaction,
  };
}

type MockPrisma = ReturnType<typeof createMockPrisma>;

describe('UserWordsService.calculateNext', () => {
  let service: UserWordsService;
  let prisma: MockPrisma;

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new UserWordsService(prisma as never);
  });

  function callCalculateNext(easeFactor: number, intervalDays: number, known: boolean) {
    return (service as any).calculateNext(easeFactor, intervalDays, known);
  }

  describe('known = true', () => {
    it('increases ease factor by 0.15 and multiplies interval', () => {
      const result = callCalculateNext(2.5, 2, true);
      expect(result.easeFactor).toBe(2.65);
      expect(result.intervalDays).toBe(5);
    });

    it('applies toFixed(2) to ease factor', () => {
      const result = callCalculateNext(1.0, 1, true);
      const easeStr = result.easeFactor.toString();
      const decimalPart = easeStr.split('.')[1] || '';
      expect(decimalPart.length).toBeLessThanOrEqual(2);
    });

    it('clamps ease factor to upper bound 3.0', () => {
      const result = callCalculateNext(2.95, 1, true);
      expect(result.easeFactor).toBe(3.0);
      expect(result.easeFactor).toBeLessThanOrEqual(3.0);
    });

    it('stays at 3.0 when ease is already at upper bound', () => {
      const result = callCalculateNext(3.0, 5, true);
      expect(result.easeFactor).toBe(3.0);
    });

    it('clamps ease factor when it would exceed 3.0', () => {
      const result = callCalculateNext(2.9, 1, true);
      expect(result.easeFactor).toBe(3.0);
    });

    it('ensures intervalDays is at least 1', () => {
      const result = callCalculateNext(1.3, 1, true);
      expect(result.intervalDays).toBeGreaterThanOrEqual(1);
    });

    it('interval is monotonically non-decreasing (same ease)', () => {
      const initialInterval = 3;
      const result = callCalculateNext(2.5, initialInterval, true);
      expect(result.intervalDays).toBeGreaterThanOrEqual(initialInterval);
    });

    it('interval is monotonically non-decreasing at lower bound ease', () => {
      const result = callCalculateNext(1.3, 1, true);
      expect(result.intervalDays).toBeGreaterThanOrEqual(1);
    });

    it('handles large interval values correctly', () => {
      const result = callCalculateNext(2.5, 100, true);
      expect(result.easeFactor).toBe(2.65);
      expect(result.intervalDays).toBe(265);
    });

    it('rounds interval to nearest integer', () => {
      const result = callCalculateNext(2.5, 3, true);
      expect(Number.isInteger(result.intervalDays)).toBe(true);
    });
  });

  describe('known = false', () => {
    it('resets intervalDays to 1 always', () => {
      const result = callCalculateNext(2.5, 10, false);
      expect(result.intervalDays).toBe(1);
    });

    it('resets to 1 even from very large interval', () => {
      const result = callCalculateNext(2.0, 999, false);
      expect(result.intervalDays).toBe(1);
    });

    it('decreases ease factor by 0.2', () => {
      const result = callCalculateNext(2.5, 1, false);
      expect(result.easeFactor).toBe(2.3);
    });

    it('applies toFixed(2) to ease factor', () => {
      const result = callCalculateNext(2.0, 1, false);
      const easeStr = result.easeFactor.toString();
      const decimalPart = easeStr.split('.')[1] || '';
      expect(decimalPart.length).toBeLessThanOrEqual(2);
    });

    it('clamps ease factor to lower bound 1.3', () => {
      const result = callCalculateNext(1.4, 1, false);
      expect(result.easeFactor).toBe(1.3);
    });

    it('stays at 1.3 when ease is already at lower bound', () => {
      const result = callCalculateNext(1.3, 5, false);
      expect(result.easeFactor).toBe(1.3);
    });

    it('clamps ease factor when it would go below 1.3', () => {
      const result = callCalculateNext(1.35, 1, false);
      expect(result.easeFactor).toBe(1.3);
    });

    it('interval is exactly 1 regardless of previous interval', () => {
      const result = callCalculateNext(1.5, 50, false);
      expect(result.intervalDays).toBe(1);
    });
  });

  describe('invariants (property-based)', () => {
    const PROPERTY_TEST_COUNT = 100;

    function randomEase(): number {
      return 1.3 + Math.random() * (3.0 - 1.3);
    }

    function randomInterval(): number {
      return Math.floor(1 + Math.random() * 1000);
    }

    it('easeFactor always stays within [1.3, 3.0] for known=true', () => {
      for (let i = 0; i < PROPERTY_TEST_COUNT; i++) {
        const ease = randomEase();
        const interval = randomInterval();
        const result = callCalculateNext(ease, interval, true);
        expect(result.easeFactor).toBeGreaterThanOrEqual(1.3);
        expect(result.easeFactor).toBeLessThanOrEqual(3.0);
      }
    });

    it('easeFactor always stays within [1.3, 3.0] for known=false', () => {
      for (let i = 0; i < PROPERTY_TEST_COUNT; i++) {
        const ease = randomEase();
        const interval = randomInterval();
        const result = callCalculateNext(ease, interval, false);
        expect(result.easeFactor).toBeGreaterThanOrEqual(1.3);
        expect(result.easeFactor).toBeLessThanOrEqual(3.0);
      }
    });

    it('intervalDays is always >= 1 for known=true', () => {
      for (let i = 0; i < PROPERTY_TEST_COUNT; i++) {
        const ease = randomEase();
        const interval = randomInterval();
        const result = callCalculateNext(ease, interval, true);
        expect(result.intervalDays).toBeGreaterThanOrEqual(1);
        expect(Number.isInteger(result.intervalDays)).toBe(true);
      }
    });

    it('intervalDays is always exactly 1 for known=false', () => {
      for (let i = 0; i < PROPERTY_TEST_COUNT; i++) {
        const ease = randomEase();
        const interval = randomInterval();
        const result = callCalculateNext(ease, interval, false);
        expect(result.intervalDays).toBe(1);
      }
    });

    it('known=true: intervalDays is monotonically non-decreasing', () => {
      for (let i = 0; i < PROPERTY_TEST_COUNT; i++) {
        const ease = 1.3 + Math.random() * (3.0 - 1.3);
        const interval = Math.floor(1 + Math.random() * 100);
        const result = callCalculateNext(ease, interval, true);
        expect(result.intervalDays).toBeGreaterThanOrEqual(interval);
      }
    });

    it('easeFactor always has at most 2 decimal places', () => {
      for (let i = 0; i < PROPERTY_TEST_COUNT; i++) {
        const ease = randomEase();
        const interval = randomInterval();
        const resultTrue = callCalculateNext(ease, interval, true);
        const resultFalse = callCalculateNext(ease, interval, false);

        const decimalsTrue = resultTrue.easeFactor.toString().split('.')[1]?.length || 0;
        const decimalsFalse = resultFalse.easeFactor.toString().split('.')[1]?.length || 0;

        expect(decimalsTrue).toBeLessThanOrEqual(2);
        expect(decimalsFalse).toBeLessThanOrEqual(2);
      }
    });
  });

  describe('boundary values', () => {
    it('ease exactly at lower bound 1.3, known=true', () => {
      const result = callCalculateNext(1.3, 1, true);
      expect(result.easeFactor).toBe(1.45);
      expect(result.intervalDays).toBeGreaterThanOrEqual(1);
    });

    it('ease exactly at upper bound 3.0, known=false', () => {
      const result = callCalculateNext(3.0, 10, false);
      expect(result.easeFactor).toBe(2.8);
      expect(result.intervalDays).toBe(1);
    });

    it('interval exactly 1, known=true', () => {
      const result = callCalculateNext(2.5, 1, true);
      expect(result.intervalDays).toBe(3);
    });

    it('very large interval, known=false still resets to 1', () => {
      const result = callCalculateNext(2.5, 99999, false);
      expect(result.intervalDays).toBe(1);
    });

    it('ease just below upper clamp threshold, known=true', () => {
      const result = callCalculateNext(2.85, 1, true);
      expect(result.easeFactor).toBe(3.0);
    });

    it('ease just above lower clamp threshold, known=false', () => {
      const result = callCalculateNext(1.5, 1, false);
      expect(result.easeFactor).toBe(1.3);
    });
  });
});

describe('UserWordsService.review', () => {
  let service: UserWordsService;
  let prisma: MockPrisma;

  const userId = 'user-1';
  const progressId = 'progress-1';

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new UserWordsService(prisma as never);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-15T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('error cases', () => {
    it('throws NotFoundException when progress does not exist', async () => {
      prisma.userWordProgress.findUnique.mockResolvedValue(null);

      await expect(
        service.review(userId, progressId, { known: true }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when progress belongs to different user', async () => {
      const otherProgress = createMockProgress({ userId: 'other-user' });
      prisma.userWordProgress.findUnique.mockResolvedValue(otherProgress);

      await expect(
        service.review(userId, progressId, { known: true }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deduplication', () => {
    it('returns deduplicated: true when clientEventId already exists', async () => {
      const progress = createMockProgress({ id: progressId, userId });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);

      const existingEvent = {
        id: 'event-1',
        userId,
        progressId,
        clientEventId: 'evt-123',
        known: true,
        easeFactorAfter: 2.65,
        intervalDaysAfter: 3,
        reviewedAt: new Date(),
        createdAt: new Date(),
      };
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(existingEvent);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.65,
        intervalDays: 3,
        status: 'known',
      });
      prisma.userWordProgress.findUnique
        .mockResolvedValueOnce(progress)
        .mockResolvedValueOnce(updatedProgress);

      const result = await service.review(userId, progressId, {
        known: true,
        clientEventId: 'evt-123',
      });

      expect(result.deduplicated).toBe(true);
      expect(result.progress.easeFactor).toBe(2.65);
      expect(result.progress.intervalDays).toBe(3);
    });

    it('does not call $transaction when deduplicated', async () => {
      const progress = createMockProgress({ id: progressId, userId });
      const existingEvent = {
        id: 'event-1',
        userId,
        progressId,
        clientEventId: 'evt-123',
        known: true,
        easeFactorAfter: 2.65,
        intervalDaysAfter: 3,
        reviewedAt: new Date(),
        createdAt: new Date(),
      };

      prisma.userWordProgress.findUnique
        .mockResolvedValueOnce(progress)
        .mockResolvedValueOnce(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(existingEvent);

      await service.review(userId, progressId, {
        known: true,
        clientEventId: 'evt-123',
      });

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('does not create duplicate review event when deduplicated', async () => {
      const progress = createMockProgress({ id: progressId, userId });
      const existingEvent = {
        id: 'event-1',
        userId,
        progressId,
        clientEventId: 'evt-123',
        known: true,
        easeFactorAfter: 2.65,
        intervalDaysAfter: 3,
        reviewedAt: new Date(),
        createdAt: new Date(),
      };

      prisma.userWordProgress.findUnique
        .mockResolvedValueOnce(progress)
        .mockResolvedValueOnce(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(existingEvent);

      await service.review(userId, progressId, {
        known: true,
        clientEventId: 'evt-123',
      });

      expect(prisma.userWordReviewEvent.create).not.toHaveBeenCalled();
    });

    it('trims whitespace from clientEventId before lookup', async () => {
      const progress = createMockProgress({ id: progressId, userId });
      const existingEvent = {
        id: 'event-1',
        userId,
        progressId,
        clientEventId: 'evt-123',
        known: true,
        easeFactorAfter: 2.65,
        intervalDaysAfter: 3,
        reviewedAt: new Date(),
        createdAt: new Date(),
      };

      prisma.userWordProgress.findUnique
        .mockResolvedValueOnce(progress)
        .mockResolvedValueOnce(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(existingEvent);

      await service.review(userId, progressId, {
        known: true,
        clientEventId: '  evt-123  ',
      });

      expect(prisma.userWordReviewEvent.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId_clientEventId: expect.objectContaining({
              clientEventId: 'evt-123',
            }),
          }),
        }),
      );
    });
  });

  describe('normal path - known=true', () => {
    it('runs update and create inside a single $transaction', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.65,
        intervalDays: 5,
        status: 'known',
        lastReviewedAt: new Date('2025-01-15T12:00:00Z'),
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);
      prisma.userWordReviewEvent.create.mockResolvedValue({ id: 'event-1' });

      await service.review(userId, progressId, { known: true });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('updates progress with correct calculated values (known=true)', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.65,
        intervalDays: 5,
        status: 'known',
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);

      await service.review(userId, progressId, { known: true });

      expect(prisma.userWordProgress.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: progressId },
          data: expect.objectContaining({
            status: 'known',
            easeFactor: 2.65,
            intervalDays: 5,
          }),
        }),
      );
    });

    it('creates review event with correct data', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.65,
        intervalDays: 5,
        status: 'known',
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);

      await service.review(userId, progressId, {
        known: true,
        clientEventId: 'evt-abc',
      });

      expect(prisma.userWordReviewEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId,
            progressId,
            clientEventId: 'evt-abc',
            known: true,
            easeFactorAfter: 2.65,
            intervalDaysAfter: 5,
          }),
        }),
      );
    });

    it('calculates nextReviewAt correctly from intervalDays', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.65,
        intervalDays: 5,
        status: 'known',
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);

      await service.review(userId, progressId, { known: true });

      const updateCall = prisma.userWordProgress.update.mock.calls[0][0];
      const nextReviewAt = updateCall.data.nextReviewAt;

      const expectedDate = new Date('2025-01-15T12:00:00Z');
      expectedDate.setDate(expectedDate.getDate() + 5);

      expect(nextReviewAt.getTime()).toBe(expectedDate.getTime());
    });

    it('returns deduplicated: false with updated progress', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.65,
        intervalDays: 5,
        status: 'known',
        lastReviewedAt: new Date('2025-01-15T12:00:00Z'),
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);
      prisma.userWordReviewEvent.create.mockResolvedValue({ id: 'event-1' });

      const result = await service.review(userId, progressId, { known: true });

      expect(result.deduplicated).toBe(false);
      expect(result.progress.easeFactor).toBe(2.65);
      expect(result.progress.intervalDays).toBe(5);
      expect(result.progress.status).toBe('known');
    });
  });

  describe('normal path - known=false', () => {
    it('resets interval to 1 and decreases ease factor', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 10,
        status: 'known',
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.3,
        intervalDays: 1,
        status: 'learning',
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);

      await service.review(userId, progressId, { known: false });

      expect(prisma.userWordProgress.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: progressId },
          data: expect.objectContaining({
            status: 'learning',
            easeFactor: 2.3,
            intervalDays: 1,
          }),
        }),
      );
    });

    it('creates review event with known=false', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 10,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.3,
        intervalDays: 1,
        status: 'learning',
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);

      await service.review(userId, progressId, {
        known: false,
        clientEventId: 'evt-xyz',
      });

      expect(prisma.userWordReviewEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            known: false,
            easeFactorAfter: 2.3,
            intervalDaysAfter: 1,
          }),
        }),
      );
    });

    it('nextReviewAt is 1 day from now when known=false', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 10,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const updatedProgress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.3,
        intervalDays: 1,
      });
      prisma.userWordProgress.update.mockResolvedValue(updatedProgress);

      await service.review(userId, progressId, { known: false });

      const updateCall = prisma.userWordProgress.update.mock.calls[0][0];
      const nextReviewAt = updateCall.data.nextReviewAt;

      const expectedDate = new Date('2025-01-15T12:00:00Z');
      expectedDate.setDate(expectedDate.getDate() + 1);

      expect(nextReviewAt.getTime()).toBe(expectedDate.getTime());
    });
  });

  describe('transaction integrity', () => {
    it('performs both progress update and event create in the same transaction callback', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      let txUpdateCalled = false;
      let txCreateCalled = false;
      const txUpdateMock = vi.fn().mockImplementation(() => {
        txUpdateCalled = true;
        return createMockProgress({ id: progressId, userId });
      });
      const txCreateMock = vi.fn().mockImplementation(() => {
        txCreateCalled = true;
        return { id: 'event-1' };
      });

      prisma.$transaction.mockImplementation(async (callback: any) => {
        const tx = {
          userWordProgress: { update: txUpdateMock },
          userWordReviewEvent: { create: txCreateMock },
        };
        return callback(tx);
      });

      await service.review(userId, progressId, {
        known: true,
        clientEventId: 'evt-tx',
      });

      expect(txUpdateCalled).toBe(true);
      expect(txCreateCalled).toBe(true);

      expect(txUpdateMock).toHaveBeenCalledBefore(txCreateMock);
    });

    it('uses transaction-scoped client (tx) for writes, not the top-level prisma', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);

      const topLevelUpdateSpy = vi.spyOn(prisma.userWordProgress, 'update');
      const topLevelCreateSpy = vi.spyOn(prisma.userWordReviewEvent, 'create');

      const txUpdateMock = vi
        .fn()
        .mockResolvedValue(createMockProgress({ id: progressId, userId }));
      const txCreateMock = vi.fn().mockResolvedValue({ id: 'event-1' });

      prisma.$transaction.mockImplementation(async (callback: any) => {
        const tx = {
          userWordProgress: { update: txUpdateMock },
          userWordReviewEvent: { create: txCreateMock },
        };
        return callback(tx);
      });

      await service.review(userId, progressId, {
        known: true,
        clientEventId: 'evt-scope',
      });

      expect(txUpdateMock).toHaveBeenCalled();
      expect(txCreateMock).toHaveBeenCalled();
      expect(topLevelUpdateSpy).not.toHaveBeenCalled();
      expect(topLevelCreateSpy).not.toHaveBeenCalled();

      topLevelUpdateSpy.mockRestore();
      topLevelCreateSpy.mockRestore();
    });
  });

  describe('without clientEventId', () => {
    it('generates a clientEventId automatically when not provided', async () => {
      const progress = createMockProgress({
        id: progressId,
        userId,
        easeFactor: 2.5,
        intervalDays: 2,
      });
      prisma.userWordProgress.findUnique.mockResolvedValue(progress);
      prisma.userWordReviewEvent.findUnique.mockResolvedValue(null);
      prisma.userWordProgress.update.mockResolvedValue(
        createMockProgress({ id: progressId, userId }),
      );
      prisma.userWordReviewEvent.create.mockResolvedValue({ id: 'event-1' });

      const result = await service.review(userId, progressId, { known: true });

      expect(result.deduplicated).toBe(false);
      expect(prisma.userWordReviewEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            clientEventId: expect.any(String),
          }),
        }),
      );
    });
  });
});

describe('UserWordsService.getTodayReviews', () => {
  let service: UserWordsService;
  let prisma: MockPrisma;

  const userId = 'user-1';

  beforeEach(() => {
    prisma = createMockPrisma();
    service = new UserWordsService(prisma as never);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-15T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns only items with nextReviewAt <= now', async () => {
    const dueItems = [
      createMockProgress({
        id: 'p1',
        userId,
        nextReviewAt: new Date('2025-01-15T10:00:00Z'),
      }),
      createMockProgress({
        id: 'p2',
        userId,
        nextReviewAt: new Date('2025-01-15T11:59:59Z'),
      }),
    ];

    prisma.userWordProgress.findMany.mockResolvedValue(dueItems);

    const result = await service.getTodayReviews(userId);

    expect(prisma.userWordProgress.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId,
          nextReviewAt: expect.objectContaining({
            lte: expect.any(Date),
          }),
        }),
      }),
    );

    const whereClause = prisma.userWordProgress.findMany.mock.calls[0][0].where;
    expect(whereClause.nextReviewAt.lte.getTime()).toBe(
      new Date('2025-01-15T12:00:00Z').getTime(),
    );
  });

  it('returns items ordered by nextReviewAt ascending', async () => {
    prisma.userWordProgress.findMany.mockResolvedValue([]);

    await service.getTodayReviews(userId);

    expect(prisma.userWordProgress.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: {
          nextReviewAt: 'asc',
        },
      }),
    );
  });

  it('returns empty array when no items are due', async () => {
    prisma.userWordProgress.findMany.mockResolvedValue([]);

    const result = await service.getTodayReviews(userId);

    expect(result).toEqual([]);
    expect(result).toHaveLength(0);
  });

  it('maps progress items through mapProgress', async () => {
    const items = [
      createMockProgress({
        id: 'p1',
        userId,
        easeFactor: 2.5,
        intervalDays: 3,
        status: 'learning',
        nextReviewAt: new Date('2025-01-15T08:00:00Z'),
        wordEntry: createMockWordEntry({
          id: 'w1',
          word: 'apple',
          definition: 'a fruit',
          exampleSentence: 'I eat an apple.',
          phonetic: '/ˈæpl/',
        }),
      }),
    ];

    prisma.userWordProgress.findMany.mockResolvedValue(items);

    const result = await service.getTodayReviews(userId);

    expect(result).toHaveLength(1);
    expect(result[0]).toHaveProperty('id', 'p1');
    expect(result[0]).toHaveProperty('easeFactor', 2.5);
    expect(result[0]).toHaveProperty('intervalDays', 3);
    expect(result[0]).toHaveProperty('status', 'learning');
    expect(result[0]).toHaveProperty('nextReviewAt');
    expect(typeof result[0].nextReviewAt).toBe('string');
    expect(result[0]).toHaveProperty('word');
    expect(result[0].word).toHaveProperty('id', 'w1');
    expect(result[0].word).toHaveProperty('word', 'apple');
    expect(result[0].word).toHaveProperty('definition', 'a fruit');
    expect(result[0].word).toHaveProperty('exampleSentence', 'I eat an apple.');
    expect(result[0].word).toHaveProperty('phonetic', '/ˈæpl/');
  });

  it('includes wordEntry relation in query', async () => {
    prisma.userWordProgress.findMany.mockResolvedValue([]);

    await service.getTodayReviews(userId);

    expect(prisma.userWordProgress.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: {
          wordEntry: true,
        },
      }),
    );
  });

  it('filters by the correct userId', async () => {
    prisma.userWordProgress.findMany.mockResolvedValue([]);

    await service.getTodayReviews(userId);

    const whereClause = prisma.userWordProgress.findMany.mock.calls[0][0].where;
    expect(whereClause.userId).toBe(userId);
  });

  it('returns items in ascending order of nextReviewAt', async () => {
    const items = [
      createMockProgress({
        id: 'p-early',
        userId,
        nextReviewAt: new Date('2025-01-10T00:00:00Z'),
      }),
      createMockProgress({
        id: 'p-middle',
        userId,
        nextReviewAt: new Date('2025-01-12T00:00:00Z'),
      }),
      createMockProgress({
        id: 'p-late',
        userId,
        nextReviewAt: new Date('2025-01-14T00:00:00Z'),
      }),
    ];

    prisma.userWordProgress.findMany.mockResolvedValue(items);

    const result = await service.getTodayReviews(userId);

    expect(result).toHaveLength(3);
    expect(result[0].id).toBe('p-early');
    expect(result[1].id).toBe('p-middle');
    expect(result[2].id).toBe('p-late');
  });
});
