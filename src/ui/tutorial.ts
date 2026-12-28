import { createUiIconSvg } from './svg.ts';

interface TutorialStep {
  readonly title: string;
  readonly summary: string;
  readonly tip: string;
}

const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    title: '1. Obiettivo e Fasce',
    summary:
      'In Meridiana si gioca a Ore (4, 6 o 8). Conquista le fasce orizzontali con la Forza più alta per ottenere Sigilli: vince chi ha più Sigilli a fine partita.',
    tip: 'Nell’ultima Ora tutte le fasce valgono 2 Sigilli!',
  },
  {
    title: '2. Alba, Draft e Mercato Nero',
    summary:
      'All’Alba ricevi +3 Vex e vedi Leggi ed Eventi. Nel Draft scegli a serpentina (5 carte all’Ora 1, poi 3; mano max 8). Al Mercato Nero puoi comprare carte 11–12 o Jolly rari già pagati per lo schieramento.',
    tip: 'Le Leggi dell’Ora successiva sono già visibili: pianifica in anticipo!',
  },
  {
    title: '3. Schieramento e Uso Doppio',
    summary:
      'A turni giochi 1 carta in una fascia (fino a 3 carte per fascia, max 1 carta coperta per Ora) oppure Passi. Carte 1–3 gratis, 4–6 costano 1 Vex, 7–8 costano 2 Vex, 9–10 costano 3 Vex.',
    tip: 'Uso doppio: puoi scartare altre carte dalla mano per coprire costi o puntate (1 Vex a carta).',
  },
  {
    title: '4. Scommesse, All-in e Raddoppio',
    summary:
      'Dopo lo schieramento puoi aprire 1–5 Vex (o All-in) su una fascia contesa. Chi lascia perde quanto puntato; chi vince il piatto può lasciarlo come Raddoppio per la prossima Ora.',
    tip: 'Con All-in coperto e vittoria della fascia, il banco aggiunge un premio pari alla tua puntata!',
  },
  {
    title: '5. Casate, Combo e Reliquie',
    summary:
      'Alba (+1 Vex), Zenit (+2 scoperta), Notte (+3 coperta), Tramonto (torna in mano se perdi). Forma Coppia (+4), Scala (+7), Affinità (+3) e Dominio (+8). Alle Ore 2 e 4 scegli 1 Reliquia permanente.',
    tip: 'Jolly Eco raddoppia una tua combo; Jolly Ladro copia la miglior combo avversaria.',
  },
  {
    title: '6. Rivelazione e Solitario',
    summary:
      'Le fasce si risolvono dall’alto in basso. In Solitario sfidi il Custode: supera la Forza target + rinforzo {0,2,4} per vincere Sigilli, raddoppiare le puntate e sbloccare nuove Reliquie.',
    tip: 'Tocca il tabellone durante la Rivelazione se vuoi velocizzare l’animazione!',
  },
];

export function renderTutorialOverlay(onClose: () => void): HTMLElement {
  let stepIdx = 0;

  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop tutorial-backdrop';
  backdrop.setAttribute('data-testid', 'tutorial-overlay');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Tutorial interattivo di Meridiana');

  const card = document.createElement('section');
  card.className = 'bottom-sheet tutorial-sheet';

  const draw = (): void => {
    card.replaceChildren();
    const step = TUTORIAL_STEPS[stepIdx]!;
    const isFirst = stepIdx === 0;
    const isLast = stepIdx === TUTORIAL_STEPS.length - 1;

    const header = document.createElement('header');
    header.className = 'bottom-sheet__header';

    const titleWrap = document.createElement('div');
    const kicker = document.createElement('span');
    kicker.className = 'tutorial-kicker';
    kicker.textContent = `Tutorial · Passo ${stepIdx + 1}/${TUTORIAL_STEPS.length}`;
    const h2 = document.createElement('h2');
    h2.className = 'bottom-sheet__title';
    h2.textContent = step.title;
    titleWrap.append(kicker, h2);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'icon-btn';
    closeBtn.setAttribute('aria-label', 'Chiudi tutorial');
    closeBtn.append(createUiIconSvg('close', 20));
    closeBtn.addEventListener('click', onClose);

    header.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'bottom-sheet__body';
    const p = document.createElement('p');
    p.className = 'sheet-copy';
    p.textContent = step.summary;

    const tipBox = document.createElement('div');
    tipBox.className = 'tutorial-tip';
    tipBox.textContent = step.tip;
    body.append(p, tipBox);

    const footer = document.createElement('footer');
    footer.className = 'bottom-sheet__footer';

    if (!isFirst) {
      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'btn btn--secondary';
      prevBtn.setAttribute('data-testid', 'secondary-cta-btn');
      prevBtn.textContent = 'Indietro';
      prevBtn.addEventListener('click', () => {
        stepIdx -= 1;
        draw();
      });
      footer.append(prevBtn);
    } else {
      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'btn btn--secondary';
      skipBtn.setAttribute('aria-label', 'Salta tutorial');
      skipBtn.textContent = 'Salta';
      skipBtn.addEventListener('click', onClose);
      footer.append(skipBtn);
    }

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn btn--primary';
    nextBtn.setAttribute('data-testid', 'primary-cta-btn');
    nextBtn.textContent = isLast ? 'Fine' : 'Avanti';
    nextBtn.addEventListener('click', () => {
      if (isLast) {
        onClose();
      } else {
        stepIdx += 1;
        draw();
      }
    });
    footer.append(nextBtn);

    card.append(header, body, footer);
  };

  draw();
  backdrop.append(card);
  return backdrop;
}
