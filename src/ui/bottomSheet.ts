import { createUiIconSvg } from './svg.ts';

export interface BottomSheetOptions {
  readonly title: string;
  readonly subtitle?: string;
  readonly dismissible: boolean;
  readonly content: HTMLElement | readonly HTMLElement[];
  readonly primaryLabel?: string;
  readonly primaryDisabled?: boolean;
  readonly onPrimary?: () => void;
  readonly secondaryLabel?: string;
  readonly secondaryDisabled?: boolean;
  readonly onSecondary?: () => void;
  readonly onClose?: () => void;
}

export function createBottomSheet(options: BottomSheetOptions): HTMLElement {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';

  const sheet = document.createElement('section');
  sheet.className = 'bottom-sheet';
  sheet.setAttribute('data-testid', 'bottom-sheet');
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-label', options.title);

  const handle = document.createElement('div');
  handle.className = 'bottom-sheet__handle';
  handle.setAttribute('aria-hidden', 'true');

  const header = document.createElement('header');
  header.className = 'bottom-sheet__header';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'bottom-sheet__titles';

  const h2 = document.createElement('h2');
  h2.className = 'bottom-sheet__title';
  h2.textContent = options.title;
  titleWrap.append(h2);

  if (options.subtitle !== undefined) {
    const sub = document.createElement('p');
    sub.className = 'bottom-sheet__subtitle';
    sub.textContent = options.subtitle;
    titleWrap.append(sub);
  }
  header.append(titleWrap);

  if (options.dismissible && options.onClose !== undefined) {
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn sheet-close-btn';
    closeBtn.setAttribute('data-testid', 'close-sheet-btn');
    closeBtn.setAttribute('aria-label', 'Chiudi pannello');
    closeBtn.append(createUiIconSvg('close', 20));
    closeBtn.addEventListener('click', options.onClose);
    header.append(closeBtn);

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        options.onClose?.();
      }
    });
  }

  const body = document.createElement('div');
  body.className = 'bottom-sheet__body';
  if (Array.isArray(options.content)) {
    body.append(...options.content);
  } else {
    body.append(options.content as HTMLElement);
  }

  sheet.append(handle, header, body);

  if (options.primaryLabel !== undefined || options.secondaryLabel !== undefined) {
    const footer = document.createElement('footer');
    footer.className = 'bottom-sheet__footer';

    if (options.secondaryLabel !== undefined) {
      const sec = document.createElement('button');
      sec.type = 'button';
      sec.className = 'btn btn--secondary';
      sec.setAttribute('data-testid', 'secondary-cta-btn');
      sec.textContent = options.secondaryLabel;
      sec.disabled = options.secondaryDisabled ?? false;
      if (sec.disabled) {
        sec.setAttribute('aria-disabled', 'true');
      }
      if (options.onSecondary !== undefined) {
        sec.addEventListener('click', options.onSecondary);
      }
      footer.append(sec);
    }

    if (options.primaryLabel !== undefined) {
      const pri = document.createElement('button');
      pri.type = 'button';
      pri.className = 'btn btn--primary';
      pri.setAttribute('data-testid', 'primary-cta-btn');
      pri.textContent = options.primaryLabel;
      pri.disabled = options.primaryDisabled ?? false;
      if (pri.disabled) {
        pri.setAttribute('aria-disabled', 'true');
      }
      if (options.onPrimary !== undefined) {
        pri.addEventListener('click', options.onPrimary);
      }
      footer.append(pri);
    }

    sheet.append(footer);
  }

  backdrop.append(sheet);
  return backdrop;
}
