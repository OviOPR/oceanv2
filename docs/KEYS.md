# Chei de acces pentru surse de date (opționale)

Toate sunt **gratuite**. Fără ele, aplicația merge, doar că straturile respective rămân goale.
Fiecare cheie se pune **doar** în `.env.local` (niciodată în chat, email sau git).

| Ce aduce                                               | Variabilă(e) în `.env.local`               | Unde o obții                                                                                                 |
| ------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Stratul „activitate de pescuit” (Global Fishing Watch) | `GFW_API_TOKEN`                            | https://globalfishingwatch.org/our-apis/ → cont → API access token                                           |
| Temperatura apei, clorofila, curenți (Copernicus)      | `COPERNICUS_USER`, `COPERNICUS_PASSWORD`   | https://data.marine.copernicus.eu/register (cont gratuit)                                                    |
| Mai multe surse pentru agentul de deșeuri (YouTube)    | `YOUTUBE_API_KEY`                          | Google Cloud Console → activezi „YouTube Data API v3” → API key                                              |
| Mai multe surse pentru agentul de deșeuri (Reddit)     | `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` | https://www.reddit.com/prefs/apps → „create app” (tip _script_); Reddit poate cere aprobare pentru acces API |

## Pași

1. Creezi contul / cheia de pe site-ul de mai sus.
2. Deschizi `.env.local` (în folderul proiectului) și completezi linia, de exemplu `GFW_API_TOKEN=…`. Salvezi.
3. Îi spui lui Claude „am adăugat cheia GFW, încarcă datele”. El verifică doar că cheia există (fără s-o afișeze) și rulează importul.

## De știut

- **Global Fishing Watch** e licențiat **CC BY-NC 4.0** (doar necomercial) — la fel ca WDPA. Site-ul trebuie să rămână necomercial dacă le folosești.
- **Valori cu `#`:** pune-le între apostrofuri, de exemplu `COPERNICUS_PASSWORD='abc#123'`. Fără ele, tot ce e după `#` e citit ca un comentariu și ignorat.
- **Copernicus:** la `COPERNICUS_USER` pune username-ul contului, nu emailul. Alege o parolă nouă, folosită doar aici. Importul cere și Python ≥ 3.10 (Claude îl configurează: `pnpm --filter @ocean/agents setup:copernicus`).
- **ACLED** nu e folosit intenționat: licența interzice afișarea pe dashboard-ul nostru și folosirea în AI fără acord scris.
