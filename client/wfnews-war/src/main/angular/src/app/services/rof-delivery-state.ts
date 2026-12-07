/** How a sent report went: at submit, by a later Sync, or by the Native Uploader. */
export type SentHow = 'direct' | 'sync' | 'background';

export interface QueuedReportState {
  submissionID: string;
  submittedAt: number;
  syncAttempts: number;
  /** Null on the web, which has no Native Uploader. */
  nativeHeld: boolean | null;
}

export interface SentReportState {
  submissionID: string;
  submittedAt: number;
  sentAt: number;
  how: SentHow;
}

/** Why a queued report left the queue unsent: a 4xx from the server, or the 24-hour limit. */
export type NotDeliveredReason = 'rejected' | 'expired';

export interface NotDeliveredReportState {
  submissionID: string;
  submittedAt: number;
  lostAt: number;
  reason: NotDeliveredReason;
  /** True after the user closed the popup that told them. */
  notified: boolean;
  /** A full copy is held for a resend (one expired report only). */
  kept?: boolean;
  /** The user discarded the copy; the next Sync deletes it. */
  discarded?: boolean;
  /** The user sent it again from the Review page. */
  resent?: boolean;
}

export interface RofDeliveryState {
  queue: QueuedReportState[];
  /** Oldest first. */
  recentSent: SentReportState[];
  /** Oldest first. */
  notDelivered: NotDeliveredReportState[];
}

/** A 4xx will get the same answer on a retry; 408 and 429 are the exceptions (RofRules.java). */
export function isPermanentFailure(status: number | undefined): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}
