# Karate 2000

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

## Planerat

- Nätspel mot vänner med [Trystero](https://github.com/dmotz/trystero) (WebRTC utan egen server) och rollback-nätkod.
