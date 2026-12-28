import type { AccountProfile } from '../backend/backendService.ts';
import { SOLITAIRE_UNLOCK_ORDER } from '../engine/constants.ts';
import {
  ACHIEVEMENT_DEFS,
  computeLevelInfo,
  getFavoriteHouse,
  type ProgressionProfile,
} from '../progression/profileData.ts';
import type { AllModeStats, SolitaireUnlocks } from '../storage/store.ts';
import { createAchievementMedalSvg } from './achievementArt.ts';
import {
  AVATAR_COLORS,
  AVATAR_SHAPES,
  AVATAR_SYMBOLS,
  createGeometricAvatarSvg,
  DEFAULT_AVATAR,
  type AvatarConfig,
} from './avatar.ts';
import { HOUSE_LABELS, MODE_LABELS, RELIC_INFO } from './i18n.ts';


export interface ProfileScreenCallbacks {
  readonly account: AccountProfile | null;
  readonly progression: ProgressionProfile;
  readonly stats: AllModeStats;
  readonly unlocks: SolitaireUnlocks;
  readonly editMode: boolean;
  readonly deleteStepConfirm: boolean;
  readonly onOpenSignup: () => void;
  readonly onOpenLogin: () => void;
  readonly onToggleEdit: () => void;
  readonly onSaveProfile: (patch: { readonly username?: string; readonly avatar?: AvatarConfig }) => void;
  readonly onCopyFriendCode: (code: string) => void;
  readonly onLogout: () => void;
  readonly onRequestDeleteAccount: () => void;
  readonly onConfirmDeleteAccount: () => void;
  readonly onCancelDeleteAccount: () => void;
}

export function renderProfileTabBody(cb: ProfileScreenCallbacks): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'tab-scroll-body';
  wrap.setAttribute('data-testid', 'profile-view');

  const lvl = computeLevelInfo(cb.progression.xp);
  const totalPlayed =
    cb.stats.solitaire.played +
    cb.stats['2p'].played +
    cb.stats['3p'].played +
    cb.stats['4p'].played;
  const totalWon =
    cb.stats.solitaire.won + cb.stats['2p'].won + cb.stats['3p'].won + cb.stats['4p'].won;
  const winPct = totalPlayed > 0 ? Math.round((totalWon / totalPlayed) * 100) : 0;
  const favHouse = getFavoriteHouse(cb.progression.houseCounts);

  // Header Profile Card
  const card = document.createElement('div');
  card.className = 'profile-hero-card';

  const topRow = document.createElement('div');
  topRow.className = 'profile-hero-row';

  const currentAvatar = cb.account?.avatar ?? DEFAULT_AVATAR;
  topRow.append(createGeometricAvatarSvg(currentAvatar, 52));

  const idInfo = document.createElement('div');
  idInfo.className = 'profile-hero-meta';
  const nameEl = document.createElement('strong');
  nameEl.setAttribute('data-testid', 'profile-username');
  nameEl.textContent = cb.account?.username ?? 'Giocatore Ospite';
  const subEl = document.createElement('span');
  subEl.className = 'tabular';
  subEl.textContent = `Livello ${lvl.level} · ${cb.progression.xp} XP`;
  idInfo.append(nameEl, subEl);
  topRow.append(idInfo);

  if (cb.account !== null) {
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn--ghost';
    editBtn.setAttribute('data-testid', 'profile-edit-btn');
    editBtn.textContent = cb.editMode ? 'Annulla' : 'Modifica';
    editBtn.addEventListener('click', cb.onToggleEdit);
    topRow.append(editBtn);
  }
  card.append(topRow);

  // Animated XP Progress Bar
  const xpBar = document.createElement('div');
  xpBar.className = 'xp-bar';
  xpBar.setAttribute('aria-label', `Progresso livello: ${lvl.currentLevelXp} su ${lvl.nextLevelXp} XP`);
  const xpFill = document.createElement('div');
  xpFill.className = 'xp-bar__fill';
  xpFill.style.width = `${Math.round(lvl.progressRatio * 100)}%`;
  xpBar.append(xpFill);
  const xpCaption = document.createElement('span');
  xpCaption.className = 'xp-caption tabular';
  xpCaption.textContent = `${lvl.currentLevelXp}/${lvl.nextLevelXp} XP per Livello ${lvl.level + 1}`;
  card.append(xpBar, xpCaption);

  if (cb.account !== null) {
    const fcRow = document.createElement('div');
    fcRow.className = 'friend-code-row';
    const fcTxt = document.createElement('span');
    fcTxt.className = 'tabular';
    fcTxt.setAttribute('data-testid', 'profile-friend-code');
    fcTxt.textContent = `Codice amico: ${cb.account.friendCode}`;
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn btn--ghost';
    copyBtn.setAttribute('data-testid', 'copy-friend-code-btn');
    copyBtn.textContent = 'Copia';
    copyBtn.addEventListener('click', () => cb.onCopyFriendCode(cb.account!.friendCode));
    fcRow.append(fcTxt, copyBtn);
    card.append(fcRow);
  }
  wrap.append(card);

  // Profile Edit Drawer (Avatar + Username)
  if (cb.account !== null && cb.editMode) {
    let draftAvatar: AvatarConfig = { ...cb.account.avatar };
    let draftName = cb.account.username;
    const editBox = document.createElement('div');
    editBox.className = 'info-box';
    const nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.className = 'text-input';
    nameIn.maxLength = 16;
    nameIn.value = draftName;
    nameIn.setAttribute('data-testid', 'profile-edit-username-input');
    nameIn.addEventListener('input', () => {
      draftName = nameIn.value;
    });

    const avBtns = document.createElement('div');
    avBtns.className = 'avatar-composer__controls';
    const shB = document.createElement('button');
    shB.type = 'button';
    shB.className = 'btn btn--ghost';
    shB.textContent = 'Forma';
    shB.addEventListener('click', () => {
      const idx = AVATAR_SHAPES.findIndex((s) => s.id === draftAvatar.shape);
      draftAvatar = { ...draftAvatar, shape: AVATAR_SHAPES[(idx + 1) % AVATAR_SHAPES.length]!.id };
      cb.onSaveProfile({ avatar: draftAvatar });
    });
    const coB = document.createElement('button');
    coB.type = 'button';
    coB.className = 'btn btn--ghost';
    coB.textContent = 'Colore';
    coB.addEventListener('click', () => {
      const idx = AVATAR_COLORS.findIndex((c) => c.id === draftAvatar.color);
      draftAvatar = { ...draftAvatar, color: AVATAR_COLORS[(idx + 1) % AVATAR_COLORS.length]!.id };
      cb.onSaveProfile({ avatar: draftAvatar });
    });
    const syB = document.createElement('button');
    syB.type = 'button';
    syB.className = 'btn btn--ghost';
    syB.textContent = 'Simbolo';
    syB.addEventListener('click', () => {
      const idx = AVATAR_SYMBOLS.findIndex((s) => s.id === draftAvatar.symbol);
      draftAvatar = { ...draftAvatar, symbol: AVATAR_SYMBOLS[(idx + 1) % AVATAR_SYMBOLS.length]!.id };
      cb.onSaveProfile({ avatar: draftAvatar });
    });
    avBtns.append(shB, coB, syB);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn--primary btn--full';
    saveBtn.setAttribute('data-testid', 'profile-save-btn');
    saveBtn.textContent = 'Salva profilo';
    saveBtn.addEventListener('click', () => {
      cb.onSaveProfile({ username: draftName, avatar: draftAvatar });
    });
    editBox.append(nameIn, avBtns, saveBtn);
    wrap.append(editBox);
  }

  // Guest registration CTA preserving local stats
  if (cb.account === null) {
    const guestCard = document.createElement('div');
    guestCard.className = 'info-box';
    const gt = document.createElement('strong');
    gt.textContent = 'Salva i tuoi progressi';
    const gp = document.createElement('span');
    gp.textContent =
      'Registrandoti trasferisci vittorie, XP, medaglie e statistiche locali nel tuo profilo senza perderne nemmeno uno.';
    const row = document.createElement('div');
    row.className = 'home-actions-row';
    const regB = document.createElement('button');
    regB.type = 'button';
    regB.className = 'btn btn--primary';
    regB.setAttribute('data-testid', 'profile-signup-btn');
    regB.textContent = 'Registrati';
    regB.addEventListener('click', cb.onOpenSignup);
    const logB = document.createElement('button');
    logB.type = 'button';
    logB.className = 'btn';
    logB.setAttribute('data-testid', 'profile-login-btn');
    logB.textContent = 'Accedi';
    logB.addEventListener('click', cb.onOpenLogin);
    row.append(regB, logB);
    guestCard.append(gt, gp, row);
    wrap.append(guestCard);
  }

  // Full Stats Grid
  const stLbl = document.createElement('p');
  stLbl.className = 'section-label';
  stLbl.textContent = 'Statistiche complete';
  const statsGrid = document.createElement('div');
  statsGrid.className = 'stats-grid tabular';

  const statCells: readonly { readonly k: string; readonly v: string }[] = [
    { k: 'Partite', v: String(totalPlayed) },
    { k: 'Vittorie', v: `${totalWon} (${winPct}%)` },
    { k: 'Serie (Max)', v: `${cb.progression.winStreak} (${cb.progression.bestStreak})` },
    { k: 'Casata preferita', v: favHouse !== null ? HOUSE_LABELS[favHouse] : '—' },
    { k: 'Combo migliore', v: cb.progression.bestComboName },
    { k: 'Puntate vinte', v: String(cb.progression.betsWon) },
  ];
  for (const item of statCells) {
    const b = document.createElement('div');
    b.className = 'info-box';
    const t = document.createElement('span');
    t.textContent = item.k;
    const val = document.createElement('strong');
    val.textContent = item.v;
    b.append(t, val);
    statsGrid.append(b);
  }
  wrap.append(stLbl, statsGrid);

  // 12 Illustrated Achievements
  const achCount = Object.keys(cb.progression.unlockedAchievements).length;
  const achLbl = document.createElement('p');
  achLbl.className = 'section-label';
  achLbl.textContent = `Obiettivi (${achCount}/${ACHIEVEMENT_DEFS.length})`;
  const achGrid = document.createElement('div');
  achGrid.className = 'ach-grid';
  for (const def of ACHIEVEMENT_DEFS) {
    const unlocked = cb.progression.unlockedAchievements[def.id] !== undefined;
    const tile = document.createElement('div');
    tile.className = `ach-tile${unlocked ? ' ach-tile--unlocked' : ''}`;
    tile.setAttribute('data-testid', `ach-${def.id}`);
    const medal = document.createElement('span');
    medal.className = `ach-medal ach-medal--${def.badgeColor}`;
    medal.append(createAchievementMedalSvg(def.id, 20));
    const txt = document.createElement('div');
    txt.className = 'ach-tile__copy';
    const tt = document.createElement('strong');
    tt.textContent = def.title;
    const td = document.createElement('span');
    td.textContent = def.description;
    txt.append(tt, td);
    tile.append(medal, txt);
    achGrid.append(tile);
  }
  wrap.append(achLbl, achGrid);

  // Solitaire Unlocks Summary
  const solLbl = document.createElement('p');
  solLbl.className = 'section-label';
  solLbl.textContent = 'Sblocchi Solitario';
  const solBox = document.createElement('div');
  solBox.className = 'info-box';
  const unlockedNames = SOLITAIRE_UNLOCK_ORDER.filter((id) =>
    id === 'jolly_ladro'
      ? cb.unlocks.unlockedJokers.includes('jolly_ladro')
      : cb.unlocks.unlockedRelics.includes(id),
  ).map((id) => (id === 'jolly_ladro' ? 'Jolly Ladro' : RELIC_INFO[id].name));
  const solTitle = document.createElement('strong');
  solTitle.textContent = `${unlockedNames.length}/${SOLITAIRE_UNLOCK_ORDER.length} ricompense sbloccate`;
  const solSub = document.createElement('span');
  solSub.textContent =
    unlockedNames.length > 0
      ? `Sbloccate: ${unlockedNames.join(', ')}`
      : 'Vinci in Solitario contro il Custode per sbloccare Bussola, Fiche d’oro e Jolly Ladro.';
  solBox.append(solTitle, solSub);
  wrap.append(solLbl, solBox);

  // Last 20 Matches History
  const histLbl = document.createElement('p');
  histLbl.className = 'section-label';
  histLbl.textContent = `Ultime partite (${cb.progression.recentMatches.length}/20)`;
  const histList = document.createElement('ul');
  histList.className = 'standings-list tabular';
  if (cb.progression.recentMatches.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'standing-row';
    emptyLi.textContent = 'Nessuna partita completata finora.';
    histList.append(emptyLi);
  } else {
    for (const m of cb.progression.recentMatches.slice(0, 20)) {
      const li = document.createElement('li');
      li.className = `standing-row${m.outcome === 'won' ? ' standing-row--winner' : ''}`;
      const outcomeLabel = m.outcome === 'won' ? 'Vinta' : m.outcome === 'drawn' ? 'Pareggio' : 'Persa';
      const left = document.createElement('span');
      left.textContent = `${MODE_LABELS[m.mode]} · ${outcomeLabel}`;
      const right = document.createElement('span');
      right.textContent = `${m.sigilli} Sig.${m.bestCombo ? ` · ${m.bestCombo}` : ''}`;
      li.append(left, right);
      histList.append(li);
    }
  }
  wrap.append(histLbl, histList);

  // Account Session Actions (Logout & Double-confirm Delete Account)
  if (cb.account !== null) {
    const accBox = document.createElement('div');
    accBox.className = 'info-box';
    const outBtn = document.createElement('button');
    outBtn.type = 'button';
    outBtn.className = 'btn btn--ghost btn--full';
    outBtn.setAttribute('data-testid', 'logout-btn');
    outBtn.textContent = 'Esci dall’account';
    outBtn.addEventListener('click', cb.onLogout);
    accBox.append(outBtn);

    if (!cb.deleteStepConfirm) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn--danger btn--full';
      delBtn.setAttribute('data-testid', 'delete-account-btn');
      delBtn.textContent = 'Elimina account';
      delBtn.addEventListener('click', cb.onRequestDeleteAccount);
      accBox.append(delBtn);
    } else {
      const warn = document.createElement('span');
      warn.textContent = 'Confermi di voler eliminare definitivamente profilo e cronologia?';
      const row = document.createElement('div');
      row.className = 'home-actions-row';
      const cancelB = document.createElement('button');
      cancelB.type = 'button';
      cancelB.className = 'btn btn--ghost';
      cancelB.setAttribute('data-testid', 'delete-account-cancel-btn');
      cancelB.textContent = 'Annulla';
      cancelB.addEventListener('click', cb.onCancelDeleteAccount);

      const confB = document.createElement('button');
      confB.type = 'button';
      confB.className = 'btn btn--danger';
      confB.setAttribute('data-testid', 'delete-account-confirm-btn');
      confB.textContent = 'Elimina ora';
      confB.addEventListener('click', cb.onConfirmDeleteAccount);

      row.append(cancelB, confB);
      accBox.append(warn, row);
    }
    wrap.append(accBox);
  }

  return wrap;
}
