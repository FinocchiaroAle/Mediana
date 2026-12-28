import type { ProgressionProfile } from '../progression/profileData.ts';
import type { AllModeStats, SolitaireUnlocks, UserSettings } from '../storage/store.ts';
import type { AvatarConfig } from '../ui/avatar.ts';
import { LocalAuthAdapter } from './localAuthAdapter.ts';
import { SupabaseAdapter } from './supabaseAdapter.ts';
import { getSupabaseEnv } from './supabaseClient.ts';
import {
  BackendError,
  type AccountProfile,
  type AccountSessionData,
  type FriendSnapshot,
} from './types.ts';

class BackendService {
  private readonly local = new LocalAuthAdapter();
  private readonly remote = new SupabaseAdapter();

  public isCloudConfigured(): boolean {
    return getSupabaseEnv().configured;
  }

  public isPasswordRecoverySupported(): boolean {
    return getSupabaseEnv().smtpEnabled && getSupabaseEnv().configured;
  }

  public async isUsernameAvailable(username: string, excludeUserId?: string): Promise<boolean> {
    if (this.isCloudConfigured()) {
      return this.remote.isUsernameAvailable(username);
    }
    return this.local.isUsernameAvailable(username, excludeUserId);
  }

  public async getCurrentSession(): Promise<AccountSessionData | null> {
    if (this.isCloudConfigured()) {
      try {
        return await this.remote.getCurrentSession();
      } catch {
        return null;
      }
    }
    return this.local.getCurrentSession();
  }

  public async signUp(input: {
    readonly username: string;
    readonly email: string;
    readonly password: string;
    readonly avatar: AvatarConfig;
    readonly guestProgression: ProgressionProfile;
    readonly settings?: UserSettings;
  }): Promise<AccountSessionData> {
    if (this.isCloudConfigured()) return this.remote.signUp(input);
    return this.local.signUp(input);
  }

  public async signIn(email: string, password: string): Promise<AccountSessionData> {
    if (this.isCloudConfigured()) return this.remote.signIn(email, password);
    return this.local.signIn(email, password);
  }

  public async signInWithGoogle(): Promise<void> {
    if (this.isCloudConfigured()) {
      return this.remote.signInWithGoogle();
    }
    throw new BackendError(
      'NOT_CONFIGURED',
      'Per "Continua con Google" configura prima Supabase (vedi SUPABASE_SETUP.md) oppure registrati con email.',
    );
  }

  public async signOut(): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.signOut();
    return this.local.signOut();
  }

  public async deleteAccount(): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.deleteAccount();
    return this.local.deleteAccount();
  }

  public async updateProfile(patch: {
    readonly username?: string;
    readonly avatar?: AvatarConfig;
  }): Promise<AccountProfile> {
    if (this.isCloudConfigured()) return this.remote.updateProfile(patch);
    return this.local.updateProfile(patch);
  }

  public async syncProgress(data: {
    readonly progression: ProgressionProfile;
    readonly stats: AllModeStats;
    readonly unlocks: SolitaireUnlocks;
    readonly settings: UserSettings;
  }): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.syncProgress(data);
    return this.local.syncProgress(data);
  }

  public async loadFriends(): Promise<FriendSnapshot> {
    if (this.isCloudConfigured()) return this.remote.loadFriends();
    return this.local.loadFriends();
  }

  public async sendFriendRequest(query: string): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.sendFriendRequest(query);
    return this.local.sendFriendRequest(query);
  }

  public async respondFriendRequest(
    friendshipId: string,
    decision: 'accepted' | 'declined' | 'cancel',
  ): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.respondFriendRequest(friendshipId, decision);
    return this.local.respondFriendRequest(friendshipId, decision);
  }

  public async removeFriend(friendId: string): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.removeFriend(friendId);
    return this.local.removeFriend(friendId);
  }

  public async blockUser(targetId: string): Promise<void> {
    if (this.isCloudConfigured()) return this.remote.blockUser(targetId);
    return this.local.blockUser(targetId);
  }
}

export const backendService = new BackendService();
export { BackendError };
export type {
  AccountProfile,
  AccountSessionData,
  FriendRequestItem,
  FriendSnapshot,
  FriendSummary,
} from './types.ts';
