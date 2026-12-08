[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/Baroosb/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/Baroosb/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

# Golden Boot Derby

Golden Boot Derby is a premium, elegant 2D soccer game played under lights on an emerald pitch with vertical mowing stripes, warm off-white chalk lines, and antique-gold accents. It is a seven-versus-seven derby: Crimson, the team you control, against Royal Blue, run by the computer. Every outfield player wears a number, both keepers wear distinct gold and green kits, and a gold-bordered scoreboard plaque in Georgia serif keeps the score and the match clock at the top of the screen.

The match flows the way a real derby should. It opens at kickoff in formation, moves into open play with dribbling, passing, tackling by pressure, shooting, keeper positioning and parries, throw-ins and goal kicks, and it celebrates a goal with a GOAL banner naming the scorer before the conceding team restarts at kickoff. A full match lasts about 150 real seconds for 90 match minutes, and at the end a gold-ruled full-time panel shows the final score and the result line, with the option to press R and play again.

## How to run it

This repository is a make.fun entry. Running `node main.ts` (with `MAKEFUN_OUTPUT_DIR` set locally if you are outside the grader container) copies the static game in `game/` and the staged screenshots in `screenshots/` into the output directory, validates that every screenshot listed in `shots.json` exists and is within the size cap, and writes the `dossier.json` summary the judge reads.

To play the game itself, serve the static files locally — for example with `node serve.ts`, which serves `game/` on http://localhost:8080 — then open `game/index.html` in a desktop browser. No build step and no network calls are needed: the game is a single Canvas 2D module at `game/src/main.js`. Move the controlled Crimson player with WASD, the arrow keys, or by holding the mouse; pass with X and shoot with Space. Click or press Space to start from the title overlay.

Controls summary: WASD / arrows / hold mouse to move, X to pass, Space to shoot, R to restart after full time.

## Bounty

This entry was built for the make.fun bounty: https://make.fun/bounty/best-soccer-game-20261207-1600

Referral code: 5hnf181h
