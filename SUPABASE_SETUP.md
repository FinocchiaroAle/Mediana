# Configurazione Supabase per Meridiana (Guida passo passo)

> **Importante:** l'uso di un account e degli amici è **completamente opzionale**. Il gioco in locale/Ospite funziona offline e anche senza configurare Supabase.  
> **Nota sulle classifiche:** i risultati partita vengono inviati dal dispositivo e sono falsificabili lato client; per questo la classifica in Meridiana vale **solo fra amici**.

---

## 1. Creare il progetto Supabase
1. Vai su **https://supabase.com/** e accedi (es. con GitHub).
2. Clicca **New project** nella tua organizzazione.
3. Scegli un **Name** (es. `meridiana`), imposta una **Database Password** sicura (salvala) e scegli la regione **Europe** più vicina (es. `Frankfurt (eu-central-1)`).
4. Attendi 1–2 minuti la creazione del database.

## 2. Recuperare URL e Chiave Pubblica (`anon`)
1. Nel menu laterale clicca **Project Settings** (ingranaggio in basso a sinistra) -> **Data API** o **API Keys**.
2. Copia:
   - **Project URL** (`https://xxxxx.supabase.co`) -> va in `VITE_SUPABASE_URL`.
   - **anon / public key** (oppure `Publishable key`) -> va in `VITE_SUPABASE_ANON_KEY`.
3. **ATTENZIONE DI SICUREZZA:** **non copiare mai** la chiave `service_role` né segreti nel repository o nei file `.env` committati!

## 3. Disattivare la conferma email (obbligatorio su piano gratuito)
Il servizio email integrato di Supabase invia solo ai membri del team con limiti stretti. Disattiva la verifica email alla registrazione:
1. Menu laterale -> **Authentication** -> **Providers** -> clicca **Email**.
2. **Disattiva** l'interruttore **Confirm email**.
3. Clicca **Save**.
4. *(Facoltativo — solo se in futuro colleghi un tuo SMTP come Resend o Brevo in Authentication -> SMTP Settings, potrai impostare `VITE_SUPABASE_SMTP_ENABLED=true` per mostrare il recupero password).*

## 4. Impostare gli indirizzi di ritorno per GitHub Pages
1. Menu laterale -> **Authentication** -> **URL Configuration**.
2. Imposta **Site URL** su:
   `https://finocchiaroale.github.io/Mediana/`
3. In **Redirect URLs** clicca **Add URL** e aggiungi:
   - `https://finocchiaroale.github.io/Mediana/`
   - `https://finocchiaroale.github.io/Mediana/**`
4. Clicca **Save changes**.

## 5. Attivare «Continua con Google»
1. Apri Google Cloud Console (**APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**, tipo *Web application*).
2. In *Authorized redirect URIs* incolla l'URL di callback mostrato da Supabase dentro **Authentication -> Providers -> Google** (ha forma `https://xxxxx.supabase.co/auth/v1/callback`).
3. Copia **Client ID** e **Client Secret** generati da Google dentro Supabase -> **Authentication -> Providers -> Google**, attiva **Enable Sign in with Google** e salva.

## 6. Applicare le migrazioni del database
1. Menu laterale Supabase -> **SQL Editor** -> **New query**.
2. Incolla ed esegui in ordine:
   - [`supabase/migrations/202612280001_initial_schema.sql`](supabase/migrations/202612280001_initial_schema.sql)
   - [`supabase/migrations/202612280002_rls_and_rpcs.sql`](supabase/migrations/202612280002_rls_and_rpcs.sql)
3. Per verificare le regole di sicurezza RLS puoi eseguire nel SQL Editor anche [`supabase/tests/rls_security.sql`](supabase/tests/rls_security.sql) (usa `ROLLBACK`, non lascia dati sporchi).

## 7. Collegare le variabili al build su GitHub Pages
Su GitHub nel repository `FinocchiaroAle/Mediana` -> **Settings -> Secrets and variables -> Actions -> Variables**:
- Aggiungi `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (e facoltativo `VITE_SUPABASE_SMTP_ENABLED=false`).
- Nel workflow di build (`.github/workflows/deploy.yml`) passale come `env:` nello step `npm run build`, poi rilancia il deploy.

## 8. Progetti gratuiti in pausa dopo 7 giorni
I progetti Supabase sul piano gratuito vanno automaticamente in pausa dopo una settimana senza traffico:
- In app apparirà il messaggio *«Server in pausa o temporaneamente non raggiungibile»* con tasto **Riprova**, mentre potrai sempre giocare **come Ospite**.
- Per riattivare il progetto: entra su `https://supabase.com/dashboard`, seleziona `meridiana` e clicca **Restore project** (attesa ~2 minuti).
