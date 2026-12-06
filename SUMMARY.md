# SUMMARY — rubiks-cube-solver-01-run-20261206

## Competition
- Slug: `rubiks-cube-solver-01-run-20261206` — "Build the best Rubik's Cube solver, 6 December 2026", $150, free entry.
- Entries close 2026-12-08T00:00:00Z (08:00 CST Dec 8); result due ~2026-12-17.
- Verified live 2026-12-06 ~09:40 CST: status `open`, `acceptingSubmissions: true`.
- Metric: shortest solve in half-turn metric over 10 drawn instances; each
  instance scored 200 + 800·min(1, par/moves)², par = scramble length − 2
  (14–16). A reward needs a score strictly above the house baseline
  (make.fun's own two-phase 1.0.0) and every instance answered.
- Runtime: `node /bot/main.ts`, Node 22, 60 s wall for the whole 10-cube
  set, 1 CPU, 512 MB, no network; two runs must write identical bytes;
  repo ≤ 1 MiB.

## Algorithm (own implementation, written in this session)
Kociemba two-phase, single file `main.ts` (22,924 bytes, no dependencies,
no shipped lookup data):
- Cubie model (cp/co/ep/eo); facelet parsing per Kociemba order U,R,F,D,L,B.
- Coordinates: twist (2187), flip (2048), slice (495), corner perm (40320),
  U/D-edge perm (40320), slice perm (24).
- Move tables + pair-distance pruning tables (flip×slice, twist×slice,
  corner×slice, edge×slice) built at run time by BFS from the move definitions.
- Phase 1: IDA* to depth ≤ 12 collecting up to 20,000 ways into G1
  (the whole reachable set at depth ≤ 12 within the node budget).
- Phase 2: IDA* over the 10 G1 moves, ways tried most promising first
  (phase-1 length + phase-2 lower bound), keeping the shortest total;
  adjacent same-face moves merged afterwards.
- All budgets are node counts (P1 30M, P2 400k/way, cube 40M) — no clock
  reads, so output is deterministic.
- The kit's two-phase baseline was run only as a black box to measure the
  bar; its solver code was not read or copied. The facelet layout and face
  turns follow the competition's published subject spec.

## Test results
- Practice set (kit, 10 cubes): score **663,744 / 1,000,000** vs house
  baseline **585,405** (+78,339). Solutions 18–21 moves, mean 20.0.
  Passed 10/10, answered 10/10. Runtime ~14 s for the set.
- 50 random scrambles drawn with the kit generator's own rule (L 16–18,
  no cancelling neighbours; seeds fixed): **50/50 solved**, verified by
  replaying each solution on the kit's `cube.mjs` model. Lengths: mean
  19.04, median 19, min 16, max 21. Projected score ~709,274.
- Determinism: two full practice runs byte-identical, matching the earlier run.
- Unit tests: facelet round-trip vs kit model 200/200; move tables vs
  brute-force cube application 300/300 (phase 1) and 300/300 (phase 2);
  encode/decode round-trips all pass. Two real bugs found and fixed in
  testing: slice coordinate solved-value (494, not 0) and phase-2 IDA*
  reusing the outer depth limit instead of the current pass depth.

## Repo
- https://github.com/mytlyy0745/rubiks-cube-solver-01-run-20261206
- Commit: (recorded below after push)
- Files: `main.ts`, `README.md`, `LICENSE` (MIT), `prompt.txt`,
  `.makefun/owner.json` (wallet 8U2d8hTQjwKfFY9CgwACn56nzAG4ngHFazePqwD24ynN).
- About website: https://make.fun/bounty/rubiks-cube-solver-01-run-20261206,
  topic: makefun.

## Kit
- `~/workspace/make-fun/scan-20261206/kit-rubiks-cube-solver-01-run-20261206/`
  (kit bundle `rubiks-cube-solver-01-run-20261206-kit.tgz`, downloaded
  2026-12-06 09:34 CST, HTTP 200).
- Reqs: `~/workspace/make-fun/scan-20261206/reqs/rubiks-cube-solver-01-run-20261206.json`.

## Notes for the coordinator
- Built, NOT bundled/checked/submitted — coordinator handles that centrally.
- No fee paid, nothing posted to X, no account registered, no OAuth,
  no API key in any file/commit/transcript.
