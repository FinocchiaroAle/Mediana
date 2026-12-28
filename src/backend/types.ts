import type { ProgressionProfile } from '../progression/profileData.ts';
import type { AllModeStats, SolitaireUnlocks, UserSettings } from '../storage/store.ts';
import type { AvatarConfig } from '../ui/avatar.ts';

export type BackendErrorCode =
  | 'OFFLINE'
  | 'PAUSED'
  | 'NOT_CONFIGURED'
  | 'INVALID_CREDENTIALS'
  | 'USERNAME_TAKEN'
  | 'EMAIL_TAKEN'
  | 'INVALID_INPUT'
  | 'RATE_LIMIT'
  | 'BLOCKED'
  | 'NOT_FOUND'
  | 'UNKNOWN';

export class BackendError extends Error {
  public readonly code: BackendErrorCode;

  public constructor(code: BackendErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'BackendError';
  }
}

export interface AccountProfile {
  readonly id: string;
  readonly username: string;
  readonly friendCode: string;
  readonly avatar: AvatarConfig;
  readonly level: number;
  readonly xp: number;
  readonly lastSeenAt: string;
}

export interface AccountSessionData {
  readonly profile: AccountProfile;
  readonly progression: ProgressionProfile;
  readonly stats: AllModeStats;
  readonly unlocks: SolitaireUnlocks;
  readonly settings?: UserSettings;
}

export interface FriendSummary {
  readonly id: string;
  readonly username: string;
  readonly friendCode: string;
  readonly avatar: AvatarConfig;
  readonly level: number;
  readonly xp: number;
  readonly lastSeenAt: string;
  readonly isOnline: boolean;
  readonly matchesPlayed: number;
  readonly matchesWon: number;
  readonly bestSigilli: number;
}

export interface FriendRequestItem {
  readonly friendshipId: string;
  readonly direction: 'incoming' | 'outgoing';
  readonly user: {
    readonly id: string;
    readonly username: string;
    readonly friendCode: string;
    readonly avatar: AvatarConfig;
    readonly level: number;
  };
  readonly createdAt: string;
}

export interface FriendSnapshot {
  readonly friends: readonly FriendSummary[];
  readonly requests: readonly FriendRequestItem[];
}
