export type NavRoute =
  | 'home'
  | 'game'
  | 'new_game'
  | 'pause'
  | 'guide'
  | 'settings'
  | 'inspector'
  | 'auth'
  | 'friend_detail';

export class AppRouter {
  private readonly onPopClose: () => void;
  private depth = 0;
  private ignoringNextPop = false;

  constructor(onPopClose: () => void) {
    this.onPopClose = onPopClose;
    if (typeof window !== 'undefined') {
      window.addEventListener('popstate', () => {
        if (this.ignoringNextPop) {
          this.ignoringNextPop = false;
          return;
        }
        if (this.depth > 0) {
          this.depth = Math.max(0, this.depth - 1);
          this.onPopClose();
        }
      });
    }
  }

  public push(route: NavRoute): void {
    if (typeof window === 'undefined' || typeof window.history?.pushState !== 'function') return;
    this.depth += 1;
    window.history.pushState({ meridianaRoute: route }, '');
  }

  public popSilently(): void {
    if (this.depth > 0 && typeof window !== 'undefined' && typeof window.history?.back === 'function') {
      this.depth -= 1;
      this.ignoringNextPop = true;
      window.history.back();
    }
  }

  public clearAllSilently(): void {
    this.depth = 0;
  }
}
