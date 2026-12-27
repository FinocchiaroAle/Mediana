// Minimal M0 application shell bootstrap (zero runtime dependencies).

const appRoot = document.getElementById('app');

if (appRoot !== null) {
  const main = document.createElement('main');
  main.setAttribute('aria-label', 'Meridiana');
  main.style.cssText =
    'max-width:480px;margin:0 auto;padding:24px 16px;font-family:system-ui,-apple-system,sans-serif;color:#1F1A17;background:#FAF6F0;min-height:100dvh;box-sizing:border-box;';

  const heading = document.createElement('h1');
  heading.textContent = 'Meridiana';

  const subtitle = document.createElement('p');
  subtitle.textContent =
    'Gioco di carte strategico e scommesse (1–4 giocatori). Base del progetto inizializzata.';

  main.append(heading, subtitle);
  appRoot.replaceChildren(main);
}
