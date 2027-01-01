# Anime Jeopardy: Cursed Edition

Gra online z kodami pokojów, buzzerami (spacja / mysz / dotyk), planszami i profilami. Wersja 1.2.

**Gra:** https://anime-jeopardy-cursed-gote.elated-tapir-7906.chatgpt.site/

Projekt `Rift Legends Power Ranking` zastąpiony grą na życzenie właściciela. Oryginał zachowany w historii Git oraz w osobnej kopii zapasowej.

## Kod
- `client/` — interfejs gry, multiplayer, profil i zestawy pytań.
- `worker/` — serwer, pokoje, rozstrzyganie buzzera, statystyki.
- `drizzle/` — migracje SQLite/D1.
- `scripts/` — build i testy.

Backend oraz logowanie działają na ChatGPT Sites (D1 + zarządzana tożsamość). Nie uruchamiać funkcji profilu bez zaufanego mechanizmu autoryzacji platformy — nagłówek tożsamości jest bezpieczny tylko za bramą uwierzytelniającą. GitHub Pages obsługuje wyłącznie statyczną stronę startową z przekierowaniem do aktywnej gry. Historia graczy pozostaje w aktualnej bazie, nie w GitHubie.

## Test i kompilacja
Wymagany Node.js >= 24. Skopiuj `.openai/hosting.example.json` do `.openai/hosting.json`, wstaw ID własnego projektu Sites. Następnie:

```sh
npm run build
npm run validate
node scripts/test-online.mjs
```

Wdrożenie wymaga platformy z właściwym bindingiem D1 oraz zaufaną warstwą logowania. Nie commituj konfiguracji prywatnej ani kluczy.
