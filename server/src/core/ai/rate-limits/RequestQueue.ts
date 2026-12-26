import type { RequestQueueSnapshot } from './RateLimitState';

export class RequestQueueError extends Error {
  public readonly code: 'queue_full' | 'queue_timeout' | 'cancelled';

  constructor(code: 'queue_full' | 'queue_timeout' | 'cancelled', message: string) {
    super(message);
    this.name = 'RequestQueueError';
    this.code = code;
  }
}

export interface RequestQueueConfig {
  readonly maxConcurrency: number;
  readonly maxQueueLength: number;
  readonly queueTimeoutMs: number;
}

interface QueueItem {
  readonly start: () => void;
  readonly reject: (err: RequestQueueError) => void;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly onAbort?: () => void;
  readonly signal?: AbortSignal;
  settled: boolean;
}

/**
 * Bounded FIFO in-memory async queue controlling AI provider concurrency.
 * Rejects cleanly when full, times out queued waiters, and honors AbortSignal cancellation.
 */
export class RequestQueue {
  public readonly maxConcurrency: number;
  public readonly maxQueueLength: number;
  public readonly queueTimeoutMs: number;

  private activeCount = 0;
  private readonly pending: QueueItem[] = [];
  private totalEnqueued = 0;
  private totalCompleted = 0;
  private totalRejected = 0;
  private totalTimedOut = 0;
  private totalCancelled = 0;

  constructor(config: RequestQueueConfig) {
    this.maxConcurrency = Math.max(1, config.maxConcurrency);
    this.maxQueueLength = Math.max(1, config.maxQueueLength);
    this.queueTimeoutMs = Math.max(50, config.queueTimeoutMs);
  }

  async run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (signal?.aborted) {
      this.totalCancelled += 1;
      throw new RequestQueueError('cancelled', 'AI request was cancelled before entering the queue.');
    }

    await this.acquireSlot(signal);
    try {
      const result = await task();
      this.totalCompleted += 1;
      return result;
    } finally {
      this.releaseSlot();
    }
  }

  private acquireSlot(signal?: AbortSignal): Promise<void> {
    if (this.activeCount < this.maxConcurrency && this.pending.length === 0) {
      this.activeCount += 1;
      this.totalEnqueued += 1;
      return Promise.resolve();
    }

    if (this.pending.length >= this.maxQueueLength) {
      this.totalRejected += 1;
      return Promise.reject(
        new RequestQueueError(
          'queue_full',
          `AI request queue is full (${this.maxQueueLength} waiting). Please retry shortly.`,
        ),
      );
    }

    this.totalEnqueued += 1;

    return new Promise<void>((resolve, reject) => {
      const item: QueueItem = {
        settled: false,
        signal,
        timer: setTimeout(() => {
          if (item.settled) return;
          item.settled = true;
          this.removePending(item);
          this.cleanupAbortListener(item);
          this.totalTimedOut += 1;
          reject(
            new RequestQueueError(
              'queue_timeout',
              `AI request timed out waiting in queue (${this.queueTimeoutMs}ms).`,
            ),
          );
        }, this.queueTimeoutMs),
        start: () => {
          if (item.settled) return;
          item.settled = true;
          clearTimeout(item.timer);
          this.cleanupAbortListener(item);
          this.activeCount += 1;
          resolve();
        },
        reject: (err: RequestQueueError) => {
          if (item.settled) return;
          item.settled = true;
          clearTimeout(item.timer);
          this.cleanupAbortListener(item);
          reject(err);
        },
        onAbort: signal
          ? () => {
              if (item.settled) return;
              this.removePending(item);
              this.totalCancelled += 1;
              item.reject(
                new RequestQueueError('cancelled', 'AI request was cancelled while queued.'),
              );
            }
          : undefined,
      };

      if (signal && item.onAbort) {
        signal.addEventListener('abort', item.onAbort, { once: true });
      }
      this.pending.push(item);
    });
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    while (this.pending.length > 0 && this.activeCount < this.maxConcurrency) {
      const next = this.pending.shift();
      if (next && !next.settled) {
        next.start();
        break;
      }
    }
  }

  private removePending(target: QueueItem): void {
    const idx = this.pending.indexOf(target);
    if (idx !== -1) this.pending.splice(idx, 1);
  }

  private cleanupAbortListener(item: QueueItem): void {
    if (item.signal && item.onAbort) {
      item.signal.removeEventListener('abort', item.onAbort);
    }
  }

  getSnapshot(): RequestQueueSnapshot {
    return {
      activeCount: this.activeCount,
      queueLength: this.pending.length,
      maxConcurrency: this.maxConcurrency,
      maxQueueLength: this.maxQueueLength,
      queueTimeoutMs: this.queueTimeoutMs,
      totalEnqueued: this.totalEnqueued,
      totalCompleted: this.totalCompleted,
      totalRejected: this.totalRejected,
      totalTimedOut: this.totalTimedOut,
      totalCancelled: this.totalCancelled,
    };
  }
}
