import type {
  AccountProfile,
  FriendSnapshot,
  FriendSummary,
} from '../backend/backendService.ts';
import type { AllModeStats } from '../storage/store.ts';
import { createGeometricAvatarSvg } from './avatar.ts';
import { createUiIconSvg } from './icons.ts';
import { buildBottomSheet } from './sheets.ts';

export type LeaderboardSort = 'wins' | 'level';

export interface FriendsTabCallbacks {
  readonly account: AccountProfile | null;
  readonly selfWins?: number;
  readonly snapshot: FriendSnapshot;
  readonly loading: boolean;
  readonly errorMessage: string | null;
  readonly sortBy: LeaderboardSort;
  readonly onOpenAuth: (mode: 'login' | 'signup') => void;
  readonly onRetry: () => void;
  readonly onSendRequest: (query: string) => void;
  readonly onRespondRequest: (id: string, decision: 'accepted' | 'declined' | 'cancel') => void;
  readonly onSelectFriend: (friend: FriendSummary) => void;
  readonly onChangeSort: (sort: LeaderboardSort) => void;
}

export function renderFriendsTabBody(cb: FriendsTabCallbacks): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'tab-scroll-body';
  wrap.setAttribute('data-testid', 'friends-view');

  // Guest empty state
  if (cb.account === null) {
    const empty = document.createElement('div');
    empty.className = 'info-box';
    const iconRow = document.createElement('div');
    iconRow.style.display = 'flex';
    iconRow.style.alignItems = 'center';
    iconRow.style.gap = 'var(--space-2)';
    iconRow.append(createUiIconSvg('friends', 22));
    const st = document.createElement('strong');
    st.textContent = 'Gioca e confrontati con gli amici';
    iconRow.append(st);

    const desc = document.createElement('span');
    desc.textContent =
      'Accedi o crea un account per aggiungere amici tramite nome utente o codice amico, vedere chi è online e consultare la classifica fra amici.';
    const row = document.createElement('div');
    row.className = 'home-actions-row';
    const logB = document.createElement('button');
    logB.type = 'button';
    logB.className = 'btn btn--primary';
    logB.setAttribute('data-testid', 'friends-login-btn');
    logB.textContent = 'Accedi';
    logB.addEventListener('click', () => cb.onOpenAuth('login'));
    const sigB = document.createElement('button');
    sigB.type = 'button';
    sigB.className = 'btn';
    sigB.setAttribute('data-testid', 'friends-signup-btn');
    sigB.textContent = 'Registrati';
    sigB.addEventListener('click', () => cb.onOpenAuth('signup'));
    row.append(logB, sigB);
    empty.append(iconRow, desc, row);
    wrap.append(empty);
    return wrap;
  }

  // Offline / Network error banner with retry
  if (cb.errorMessage !== null) {
    const errCard = document.createElement('div');
    errCard.className = 'info-box';
    errCard.setAttribute('data-testid', 'friends-error-box');
    const st = document.createElement('strong');
    st.textContent = 'Rete o server non disponibile';
    const sp = document.createElement('span');
    sp.textContent = cb.errorMessage;
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'btn btn--primary btn--full';
    retryBtn.setAttribute('data-testid', 'friends-retry-btn');
    retryBtn.append(createUiIconSvg('restart', 18), document.createTextNode('Riprova'));
    retryBtn.addEventListener('click', cb.onRetry);
    errCard.append(st, sp, retryBtn);
    wrap.append(errCard);
    return wrap;
  }

  // Add Friend by Username or Friend Code
  const searchCard = document.createElement('div');
  searchCard.className = 'info-box';
  const sLbl = document.createElement('strong');
  sLbl.textContent = 'Aggiungi amico';
  const sRow = document.createElement('div');
  sRow.className = 'friend-search-row';
  const sIn = document.createElement('input');
  sIn.type = 'text';
  sIn.className = 'text-input';
  sIn.setAttribute('data-testid', 'friend-search-input');
  sIn.placeholder = 'Nome utente o MRD-XXXXXX';
  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'btn btn--primary';
  addBtn.setAttribute('data-testid', 'friend-add-btn');
  addBtn.textContent = 'Invia';
  addBtn.addEventListener('click', () => cb.onSendRequest(sIn.value));
  sRow.append(sIn, addBtn);
  searchCard.append(sLbl, sRow);
  wrap.append(searchCard);

  if (cb.loading) {
    const loadingEl = document.createElement('div');
    loadingEl.className = 'info-box';
    loadingEl.textContent = 'Aggiornamento lista amici…';
    wrap.append(loadingEl);
  }

  // Pending Incoming & Outgoing Requests
  const incoming = cb.snapshot.requests.filter((r) => r.direction === 'incoming');
  const outgoing = cb.snapshot.requests.filter((r) => r.direction === 'outgoing');

  if (incoming.length > 0 || outgoing.length > 0) {
    const rLbl = document.createElement('p');
    rLbl.className = 'section-label';
    rLbl.textContent = `Richieste (${incoming.length + outgoing.length})`;
    wrap.append(rLbl);

    for (const req of incoming) {
      const row = document.createElement('div');
      row.className = 'friend-card';
      row.setAttribute('data-testid', `friend-req-in-${req.user.username}`);
      const left = document.createElement('div');
      left.className = 'friend-card__identity';
      left.append(createGeometricAvatarSvg(req.user.avatar, 36));
      const meta = document.createElement('div');
      meta.className = 'friend-card__meta';
      const n = document.createElement('strong');
      n.textContent = req.user.username;
      const lv = document.createElement('span');
      lv.textContent = `Livello ${req.user.level} · Vuole aggiungerti`;
      meta.append(n, lv);
      left.append(meta);

      const btns = document.createElement('div');
      btns.className = 'friend-card__actions';
      const acc = document.createElement('button');
      acc.type = 'button';
      acc.className = 'btn btn--primary';
      acc.setAttribute('data-testid', `accept-req-${req.user.username}`);
      acc.textContent = 'Accetta';
      acc.addEventListener('click', () => cb.onRespondRequest(req.friendshipId, 'accepted'));
      const dec = document.createElement('button');
      dec.type = 'button';
      dec.className = 'btn btn--ghost';
      dec.setAttribute('data-testid', `decline-req-${req.user.username}`);
      dec.textContent = 'Rifiuta';
      dec.addEventListener('click', () => cb.onRespondRequest(req.friendshipId, 'declined'));
      btns.append(acc, dec);

      row.append(left, btns);
      wrap.append(row);
    }

    for (const req of outgoing) {
      const row = document.createElement('div');
      row.className = 'friend-card';
      row.setAttribute('data-testid', `friend-req-out-${req.user.username}`);
      const left = document.createElement('div');
      left.className = 'friend-card__identity';
      left.append(createGeometricAvatarSvg(req.user.avatar, 36));
      const meta = document.createElement('div');
      meta.className = 'friend-card__meta';
      const n = document.createElement('strong');
      n.textContent = req.user.username;
      const lv = document.createElement('span');
      lv.textContent = 'Richiesta inviata';
      meta.append(n, lv);
      left.append(meta);

      const cancelB = document.createElement('button');
      cancelB.type = 'button';
      cancelB.className = 'btn btn--ghost';
      cancelB.setAttribute('data-testid', `cancel-req-${req.user.username}`);
      cancelB.textContent = 'Annulla';
      cancelB.addEventListener('click', () => cb.onRespondRequest(req.friendshipId, 'cancel'));

      row.append(left, cancelB);
      wrap.append(row);
    }
  }

  // Friends List
  const fLbl = document.createElement('p');
  fLbl.className = 'section-label';
  fLbl.textContent = `Amici (${cb.snapshot.friends.length})`;
  wrap.append(fLbl);

  if (cb.snapshot.friends.length === 0) {
    const emptyF = document.createElement('div');
    emptyF.className = 'info-box';
    const st = document.createElement('strong');
    st.textContent = 'Nessun amico ancora';
    const sp = document.createElement('span');
    sp.textContent = 'Condividi il tuo codice dal Profilo oppure cerca un nome utente qui sopra.';
    emptyF.append(st, sp);
    wrap.append(emptyF);
  } else {
    for (const fr of cb.snapshot.friends) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'friend-card friend-card--clickable';
      row.setAttribute('data-testid', `friend-row-${fr.username}`);
      const left = document.createElement('div');
      left.className = 'friend-card__identity';
      left.append(createGeometricAvatarSvg(fr.avatar, 36));
      const meta = document.createElement('div');
      meta.className = 'friend-card__meta';
      const n = document.createElement('strong');
      n.textContent = fr.username;
      const st = document.createElement('span');
      st.className = fr.isOnline ? 'presence-online' : '';
      st.textContent = fr.isOnline
        ? `Livello ${fr.level} · Online`
        : `Livello ${fr.level} · Ultimo accesso recente`;
      meta.append(n, st);
      left.append(meta);

      const right = document.createElement('span');
      right.className = 'pill tabular';
      right.textContent = `${fr.matchesWon} vinte`;
      row.append(left, right);
      row.addEventListener('click', () => cb.onSelectFriend(fr));
      wrap.append(row);
    }

    // Friends Leaderboard (wins / level)
    const lbLbl = document.createElement('p');
    lbLbl.className = 'section-label';
    lbLbl.textContent = 'Classifica fra amici';
    const sortRow = document.createElement('div');
    sortRow.className = 'seg-grid';
    const bWins = document.createElement('button');
    bWins.type = 'button';
    bWins.className = `seg-btn${cb.sortBy === 'wins' ? ' seg-btn--active' : ''}`;
    bWins.setAttribute('data-testid', 'leaderboard-sort-wins');
    bWins.textContent = 'Per Vittorie';
    bWins.addEventListener('click', () => cb.onChangeSort('wins'));

    const bLvl = document.createElement('button');
    bLvl.type = 'button';
    bLvl.className = `seg-btn${cb.sortBy === 'level' ? ' seg-btn--active' : ''}`;
    bLvl.setAttribute('data-testid', 'leaderboard-sort-level');
    bLvl.textContent = 'Per Livello';
    bLvl.addEventListener('click', () => cb.onChangeSort('level'));
    sortRow.append(bWins, bLvl);

    const lbList = document.createElement('ul');
    lbList.className = 'standings-list tabular';
    const entries: {
      readonly label: string;
      readonly wins: number;
      readonly level: number;
      readonly xp: number;
      readonly isSelf: boolean;
    }[] = [
      {
        label: `Tu (${cb.account.username})`,
        wins: cb.selfWins ?? 0,
        level: cb.account.level,
        xp: cb.account.xp,
        isSelf: true,
      },
      ...cb.snapshot.friends.map((f) => ({
        label: f.username,
        wins: f.matchesWon,
        level: f.level,
        xp: f.xp,
        isSelf: false,
      })),
    ];
    entries.sort((a, b) =>
      cb.sortBy === 'wins'
        ? b.wins - a.wins || b.level - a.level
        : b.level - a.level || b.xp - a.xp,
    );
    entries.forEach((entry, idx) => {
      const li = document.createElement('li');
      li.className = `standing-row${entry.isSelf ? ' standing-row--winner' : ''}`;
      const left = document.createElement('span');
      left.textContent = `#${idx + 1} ${entry.label}`;
      const right = document.createElement('span');
      right.textContent =
        cb.sortBy === 'wins' ? `${entry.wins} vittorie` : `Liv. ${entry.level} (${entry.xp} XP)`;
      li.append(left, right);
      lbList.append(li);
    });

    const lbNote = document.createElement('p');
    lbNote.className = 'sheet-subtitle';
    lbNote.textContent = 'Classifica locale solo fra amici (statistiche inviate dal dispositivo).';

    wrap.append(lbLbl, sortRow, lbList, lbNote);
  }

  return wrap;
}

export function renderFriendDetailSheet(options: {
  readonly friend: FriendSummary;
  readonly selfName: string;
  readonly selfStats: AllModeStats;
  readonly selfLevel: number;
  readonly onRemove: () => void;
  readonly onBlock: () => void;
  readonly onClose: () => void;
}): HTMLElement {
  const { friend, selfStats } = options;
  const selfPlayed =
    selfStats.solitaire.played + selfStats['2p'].played + selfStats['3p'].played + selfStats['4p'].played;
  const selfWon =
    selfStats.solitaire.won + selfStats['2p'].won + selfStats['3p'].won + selfStats['4p'].won;
  const selfBest = Math.max(
    selfStats.solitaire.bestSigilli,
    selfStats['2p'].bestSigilli,
    selfStats['3p'].bestSigilli,
    selfStats['4p'].bestSigilli,
  );

  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = 'var(--space-2)';

  const hdr = document.createElement('div');
  hdr.className = 'profile-hero-row';
  hdr.append(createGeometricAvatarSvg(friend.avatar, 48));
  const info = document.createElement('div');
  info.className = 'profile-hero-meta';
  const st = document.createElement('strong');
  st.textContent = friend.username;
  const sp = document.createElement('span');
  sp.textContent = friend.isOnline
    ? `Livello ${friend.level} · Online`
    : `Livello ${friend.level} · Codice ${friend.friendCode}`;
  info.append(st, sp);
  hdr.append(info);
  wrap.append(hdr);

  const cmp = document.createElement('div');
  cmp.className = 'stats-grid tabular';
  const pairs: readonly { readonly k: string; readonly mine: string; readonly theirs: string }[] = [
    { k: 'Livello', mine: String(options.selfLevel), theirs: String(friend.level) },
    { k: 'Vittorie', mine: String(selfWon), theirs: String(friend.matchesWon) },
    { k: 'Partite', mine: String(selfPlayed), theirs: String(friend.matchesPlayed) },
    { k: 'Top Sigilli', mine: String(selfBest), theirs: String(friend.bestSigilli) },
  ];
  for (const row of pairs) {
    const box = document.createElement('div');
    box.className = 'info-box';
    const k = document.createElement('strong');
    k.textContent = row.k;
    const vSelf = document.createElement('span');
    vSelf.textContent = `${options.selfName}: ${row.mine}`;
    const vFriend = document.createElement('span');
    vFriend.textContent = `${friend.username}: ${row.theirs}`;
    box.append(k, vSelf, vFriend);
    cmp.append(box);
  }
  wrap.append(cmp);

  return buildBottomSheet({
    title: 'Confronto Amico',
    testId: 'friend-detail-sheet',
    center: true,
    onBack: options.onClose,
    content: wrap,
    secondary: {
      label: 'Rimuovi',
      testId: 'friend-remove-btn',
      variant: 'ghost',
      onClick: options.onRemove,
    },
    primary: {
      label: 'Blocca',
      testId: 'friend-block-btn',
      variant: 'danger',
      onClick: options.onBlock,
    },
  });
}
