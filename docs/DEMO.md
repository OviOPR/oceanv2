# Cum pornești demo-ul Nereus

> **Cel mai simplu:** deschide Claude Code în folderul proiectului și scrie
> „pornește demo-ul cu link public” sau „oprește demo-ul”.

## Pornire

1. Deschide **OrbStack** (baza de date rulează în Docker).

   > Doar prima dată după instalarea Node 26: în Terminal rulează `sudo npm install -g corepack` (cere parola Mac-ului). Node 26 nu mai include `corepack`.

2. Deschide **Terminal** și intră în folderul proiectului:

   ```bash
   cd "/Users/opreaovidiu/ocean 2"
   ```

3. Alege una dintre comenzi:

   | Ce vrei                                         | Comandă                                     |
   | ----------------------------------------------- | ------------------------------------------- |
   | Doar pe Mac-ul tău (http://localhost:3000)      | `corepack pnpm demo`                        |
   | Cu link public pentru alții                     | `corepack pnpm demo --share`                |
   | Pornire mai rapidă (n-ai schimbat nimic în cod) | adaugă `--skip-build` la oricare de mai sus |

4. Așteaptă mesajul `✓ Nereus is running…` (și, cu `--share`, `✓ Public link: https://….trycloudflare.com`).
   Prima pornire durează cam un minut (construiește site-ul).

## Oprire (ca să nu consume)

1. În fereastra Terminal unde rulează: **Ctrl+C** (oprește site-ul și linkul public).
2. Oprește și baza de date:

   ```bash
   corepack pnpm db:stop
   ```

3. Opțional: închide OrbStack.

## De știut

- Linkul public merge **doar cât timp Mac-ul e pornit** și fereastra Terminal e deschisă; la fiecare pornire primești alt link.
- **Oricine are linkul poate folosi chatul**, plătit din creditul Anthropic (~0,02 $ / întrebare; limitele din cod rămân active). Trimite linkul doar celor cu care faci demo-ul și oprește-l după.
- Dacă linkul nu se deschide imediat, mai așteaptă un minut (DNS).
- Dacă apare „Port 3000 is in use”: un server vechi încă rulează. Închide-l sau pornește cu `PORT=3002 corepack pnpm demo`.
- Dacă apare „Docker is not running”: deschide OrbStack și rulează comanda din nou.
