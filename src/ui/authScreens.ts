import { backendService, BackendError, type AccountSessionData } from '../backend/backendService.ts';
import type { ProgressionProfile } from '../progression/profileData.ts';
import type { UserSettings } from '../storage/store.ts';
import {
  AVATAR_COLORS,
  AVATAR_SHAPES,
  AVATAR_SYMBOLS,
  createGeometricAvatarSvg,
  DEFAULT_AVATAR,
  type AvatarConfig,
} from './avatar.ts';
import { createUiIconSvg } from './icons.ts';
import { buildBottomSheet } from './sheets.ts';

export type AuthMode = 'login' | 'signup';

export function renderAuthSheet(options: {
  readonly initialMode: AuthMode;
  readonly guestProgression: ProgressionProfile;
  readonly settings: UserSettings;
  readonly onAuthenticated: (session: AccountSessionData) => void;
  readonly onClose: () => void;
}): HTMLElement {
  let mode: AuthMode = options.initialMode;
  let avatar: AvatarConfig = { ...DEFAULT_AVATAR };
  let usernameVal = '';
  let emailVal = '';
  let passwordVal = '';
  let showPassword = false;
  let inFlight = false;
  let errorText = '';
  let usernameStatus: { readonly text: string; readonly ok: boolean } | null = null;
  let checkSeq = 0;

  const content = document.createElement('div');
  content.className = 'auth-form';

  const backdrop = buildBottomSheet({
    title: mode === 'login' ? 'Accedi' : 'Crea account',
    subtitle:
      mode === 'login'
        ? 'Riprendi profilo, amici e statistiche'
        : 'I tuoi progressi da ospite verranno salvati',
    testId: 'auth-sheet',
    center: true,
    onBack: options.onClose,
    content,
  });

  const titleEl = backdrop.querySelector<HTMLElement>('.sheet-title');
  const subtitleEl = backdrop.querySelector<HTMLElement>('.sheet-subtitle');

  const checkUsernameLive = async (val: string, statusNode: HTMLElement) => {
    const clean = val.trim();
    if (clean.length === 0) {
      usernameStatus = null;
      statusNode.textContent = '';
      return;
    }
    if (!/^[A-Za-z0-9_]{3,16}$/.test(clean)) {
      usernameStatus = { text: 'Usa 3–16 caratteri (lettere, numeri o _)', ok: false };
      statusNode.textContent = usernameStatus.text;
      statusNode.className = 'field-hint field-hint--err';
      return;
    }
    const seq = ++checkSeq;
    statusNode.textContent = 'Controllo disponibilità…';
    statusNode.className = 'field-hint';
    try {
      const free = await backendService.isUsernameAvailable(clean);
      if (seq !== checkSeq) return;
      usernameStatus = free
        ? { text: 'Nome utente disponibile', ok: true }
        : { text: 'Nome utente già occupato', ok: false };
      statusNode.textContent = usernameStatus.text;
      statusNode.className = free ? 'field-hint field-hint--ok' : 'field-hint field-hint--err';
    } catch {
      if (seq !== checkSeq) return;
      statusNode.textContent = '';
    }
  };

  const renderForm = () => {
    content.replaceChildren();
    if (titleEl) titleEl.textContent = mode === 'login' ? 'Accedi' : 'Crea account';
    if (subtitleEl) {
      subtitleEl.textContent =
        mode === 'login'
          ? 'Riprendi profilo, amici e statistiche'
          : 'I tuoi progressi da ospite verranno uniti al profilo';
    }

    if (mode === 'signup') {
      // Avatar composer row
      const avWrap = document.createElement('div');
      avWrap.className = 'avatar-composer';
      const avPrev = document.createElement('div');
      avPrev.className = 'avatar-composer__preview';
      avPrev.append(createGeometricAvatarSvg(avatar, 48));

      const avControls = document.createElement('div');
      avControls.className = 'avatar-composer__controls';
      const cycleBtn = (
        label: string,
        testId: string,
        onCycle: () => void,
      ) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn--ghost';
        b.setAttribute('data-testid', testId);
        b.textContent = label;
        b.addEventListener('click', onCycle);
        return b;
      };
      avControls.append(
        cycleBtn('Forma', 'avatar-cycle-shape', () => {
          const i = AVATAR_SHAPES.findIndex((s) => s.id === avatar.shape);
          avatar = { ...avatar, shape: AVATAR_SHAPES[(i + 1) % AVATAR_SHAPES.length]!.id };
          renderForm();
        }),
        cycleBtn('Colore', 'avatar-cycle-color', () => {
          const i = AVATAR_COLORS.findIndex((c) => c.id === avatar.color);
          avatar = { ...avatar, color: AVATAR_COLORS[(i + 1) % AVATAR_COLORS.length]!.id };
          renderForm();
        }),
        cycleBtn('Simbolo', 'avatar-cycle-symbol', () => {
          const i = AVATAR_SYMBOLS.findIndex((s) => s.id === avatar.symbol);
          avatar = { ...avatar, symbol: AVATAR_SYMBOLS[(i + 1) % AVATAR_SYMBOLS.length]!.id };
          renderForm();
        }),
      );
      avWrap.append(avPrev, avControls);
      content.append(avWrap);

      // Username field + live feedback
      const uGroup = document.createElement('div');
      uGroup.className = 'field-group';
      const uLbl = document.createElement('label');
      uLbl.className = 'field-label';
      uLbl.textContent = 'Nome utente (3–16 caratteri)';
      const uInput = document.createElement('input');
      uInput.type = 'text';
      uInput.className = 'text-input';
      uInput.setAttribute('data-testid', 'auth-username-input');
      uInput.placeholder = 'es. Sole_Meridiana';
      uInput.maxLength = 16;
      uInput.value = usernameVal;
      const uHint = document.createElement('span');
      uHint.setAttribute('data-testid', 'auth-username-hint');
      if (usernameStatus !== null) {
        uHint.textContent = usernameStatus.text;
        uHint.className = usernameStatus.ok ? 'field-hint field-hint--ok' : 'field-hint field-hint--err';
      } else {
        uHint.className = 'field-hint';
      }
      uInput.addEventListener('input', () => {
        usernameVal = uInput.value;
        void checkUsernameLive(usernameVal, uHint);
      });
      uGroup.append(uLbl, uInput, uHint);
      content.append(uGroup);
    }

    // Email
    const eGroup = document.createElement('div');
    eGroup.className = 'field-group';
    const eLbl = document.createElement('label');
    eLbl.className = 'field-label';
    eLbl.textContent = 'Email';
    const eInput = document.createElement('input');
    eInput.type = 'email';
    eInput.className = 'text-input';
    eInput.setAttribute('data-testid', 'auth-email-input');
    eInput.placeholder = 'nome@esempio.it';
    eInput.autocomplete = 'email';
    eInput.value = emailVal;
    eInput.addEventListener('input', () => {
      emailVal = eInput.value;
    });
    eGroup.append(eLbl, eInput);
    content.append(eGroup);

    // Password + Show/Hide >= 48px
    const pGroup = document.createElement('div');
    pGroup.className = 'field-group';
    const pLbl = document.createElement('label');
    pLbl.className = 'field-label';
    pLbl.textContent = mode === 'signup' ? 'Password (minimo 8 caratteri)' : 'Password';
    const pRow = document.createElement('div');
    pRow.className = 'password-row';
    const pInput = document.createElement('input');
    pInput.type = showPassword ? 'text' : 'password';
    pInput.className = 'text-input';
    pInput.setAttribute('data-testid', 'auth-password-input');
    pInput.placeholder = '••••••••';
    pInput.autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
    pInput.value = passwordVal;
    pInput.addEventListener('input', () => {
      passwordVal = pInput.value;
    });
    const eyeBtn = document.createElement('button');
    eyeBtn.type = 'button';
    eyeBtn.className = 'icon-btn';
    eyeBtn.setAttribute('data-testid', 'auth-toggle-password');
    eyeBtn.setAttribute('aria-label', showPassword ? 'Nascondi password' : 'Mostra password');
    eyeBtn.append(createUiIconSvg('eye', 20));
    eyeBtn.addEventListener('click', () => {
      showPassword = !showPassword;
      renderForm();
    });
    pRow.append(pInput, eyeBtn);
    pGroup.append(pLbl, pRow);
    content.append(pGroup);

    if (errorText !== '') {
      const errBox = document.createElement('div');
      errBox.className = 'field-error-box';
      errBox.setAttribute('data-testid', 'auth-error-msg');
      errBox.setAttribute('role', 'alert');
      errBox.textContent = errorText;
      content.append(errBox);
    }

    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'btn btn--primary btn--full';
    submitBtn.setAttribute('data-testid', 'auth-submit-btn');
    submitBtn.disabled = inFlight;
    submitBtn.textContent = inFlight
      ? 'Attendere…'
      : mode === 'login'
        ? 'Accedi'
        : 'Registrati';

    submitBtn.addEventListener('click', async () => {
      if (inFlight) return;
      errorText = '';
      if (!emailVal.trim().includes('@')) {
        errorText = 'Inserisci un indirizzo email valido.';
        renderForm();
        return;
      }
      if (passwordVal.length < 8) {
        errorText = 'La password deve avere almeno 8 caratteri.';
        renderForm();
        return;
      }
      if (mode === 'signup' && !/^[A-Za-z0-9_]{3,16}$/.test(usernameVal.trim())) {
        errorText = 'Nome utente non valido (3–16 caratteri alfanumerici o _).';
        renderForm();
        return;
      }

      inFlight = true;
      renderForm();
      try {
        const session =
          mode === 'login'
            ? await backendService.signIn(emailVal, passwordVal)
            : await backendService.signUp({
                username: usernameVal,
                email: emailVal,
                password: passwordVal,
                avatar,
                guestProgression: options.guestProgression,
                settings: options.settings,
              });
        inFlight = false;
        options.onAuthenticated(session);
      } catch (err) {
        inFlight = false;
        errorText =
          err instanceof BackendError ? err.message : 'Impossibile completare l’operazione.';
        renderForm();
      }
    });
    content.append(submitBtn);

    // Optional Google OAuth trigger
    const gBtn = document.createElement('button');
    gBtn.type = 'button';
    gBtn.className = 'btn btn--ghost btn--full';
    gBtn.setAttribute('data-testid', 'auth-google-btn');
    gBtn.textContent = 'Continua con Google';
    gBtn.addEventListener('click', async () => {
      try {
        await backendService.signInWithGoogle();
      } catch (err) {
        errorText = err instanceof BackendError ? err.message : 'Accesso Google non disponibile.';
        renderForm();
      }
    });
    content.append(gBtn);

    // Password recovery ONLY shown when SMTP is explicitly configured
    if (mode === 'login' && backendService.isPasswordRecoverySupported()) {
      const recNote = document.createElement('p');
      recNote.className = 'sheet-subtitle';
      recNote.style.textAlign = 'center';
      recNote.textContent = 'Recupero password disponibile via email configurata.';
      content.append(recNote);
    }

    const switchBtn = document.createElement('button');
    switchBtn.type = 'button';
    switchBtn.className = 'btn btn--ghost btn--full';
    switchBtn.setAttribute('data-testid', 'auth-switch-mode-btn');
    switchBtn.textContent =
      mode === 'login' ? 'Nuovo giocatore? Registrati' : 'Hai già un account? Accedi';
    switchBtn.addEventListener('click', () => {
      mode = mode === 'login' ? 'signup' : 'login';
      errorText = '';
      renderForm();
    });
    content.append(switchBtn);
  };

  renderForm();
  return backdrop;
}
