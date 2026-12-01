# Karate 2000

### ▶ [Spela nu: fredrikakesson.github.io/Karate2000](https://fredrikakesson.github.io/Karate2000/)

Ett eget 1-mot-1 karatespel i retrostil, byggt för att spelas i liggande läge på mobilen. Spelet är en statisk webbsida och körs direkt från GitHub Pages.

## Spela

- **Mobil:** spaken till vänster för att gå, hoppa (upp) och huka (ned). Håll bakåt för att blockera. Knapparna **SLAG** och **SPARK** till höger.
- **Tangentbord:** piltangenter eller WASD, **Z/J** = slag, **X/K** = spark, **M** = ljud av/på.

| Teknik | Kontroll | Poäng |
|---|---|---|
| Rakt slag | Slag | Halv |
| Högt slag | Upp + slag | Halv |
| Lågt slag | Ned + slag | Halv |
| Utfallsslag | Framåt + slag | Hel |
| Framspark | Spark | Halv |
| Hög spark | Upp + spark | Hel |
| Svep | Ned + spark | Hel |
| Flygande spark | Framåt + spark (eller spark i luften) | Hel |
| Rundspark | Bakåt + spark | Hel |

Först till två hela poäng vinner. Vinn mot datorn för att möta nästa bälte, från gult till svart.

## Utveckla

```bash
npm install
npm run dev      # startar lokalt på http://localhost:5173
npm run build    # bygger till dist/
```

## Struktur

- `src/sim.ts`: deterministisk spellogik med fast tidssteg (60 Hz). Samma input ger samma resultat, så den kan användas för rollback-nätspel.
- `src/pose.ts`: skelettposer för alla tekniker. Figurerna ritas i kod, inga bildfiler.
- `src/ai.ts`: datormotståndare med sju svårighetsnivåer.
- `src/render.ts`, `src/font.ts`: pixelgrafik, egen pixelfont och HUD.
- `src/input.ts`: tangentbord och touchkontroller.
- `src/audio.ts`: syntetiserade ljudeffekter med WebAudio.
- `src/music.ts` och `public/music/`: bakgrundsmusik. "Kung Fu Arcade" spelas i menyerna, matcherna är utan musik, och "Kung Fu Circuit" är sparad till väntan vid anslutning i nätspelet.

## Publicering

GitHub Actions (`.github/workflows/deploy.yml`) bygger och publicerar till GitHub Pages vid varje push till `main`. Pages måste slås på en gång: **Settings → Pages → Source: GitHub Actions**.

## Nätspel

Välj **MOT VÄN ONLINE** på startskärmen:

- **Skapa rum och bjud in:** du får en kod och en länk att dela. Vännen öppnar länken eller skriver in koden.
- **Lobbyn:** alla som är inne i nätspelsmenyn syns i en lista, och du kan utmana dem direkt.

Webbläsarna hittar varandra via publika Nostr-reläer med [Trystero](https://github.com/dmotz/trystero) och spelar sedan direkt mot varandra över WebRTC, utan egen server. Nätkoden är rollback med två bildrutors input-fördröjning (`src/net/session.ts`): motståndarens input gissas tills den kommer fram, och vid fel gissning spolas spelet tillbaka och räknas om.

- `src/net/online.ts`: lobby och matchrum (Trystero).
- `src/net/session.ts`: rollback, tidssynk och kontrollsummor som upptäcker osynk.
- `?relay=wss://...` i adressen byter Nostr-relä, till exempel för test mot ett lokalt relä.

Vissa mobilnät och företagsnät tillåter inte direktkopplingar. Då behövs en TURN-server, vilket inte finns med ännu.
