# Aeon's Lab

A Chrome extension for the game [Mush](https://emush.eternaltwin.org), providing two tools accessible via side panels on the game page:

- **Planetary Review** — analyses a planet's sector composition and rates it across resources, danger, and special properties.
- **Expedition Simulator** — simulates expedition outcomes, calculating damage distributions, survival odds, and loot probabilities across pessimist / average / optimist scenarios.

## Development

```bash
npm install   # install test dependencies
npm test      # run the Jest test suite
```

Supports `https://emush.eternaltwin.org/game*` and `http://localhost/*`.

Todo:
- Counters for the projects (how many done, how many remaining, advices for MAJ...)
- Remove the kitchen
- Do something to see the names ?
- Stuff to only display remaining ?
- Investigate the bug on losing data for projects
- Exporter un résumé des projets
- Bug sur l'import de planète

Done since last update:
- Improved the way the extension saves things, to avoid bugs where data is lost.
