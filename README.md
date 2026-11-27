# Diff two texts faster

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/lynFu/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/lynFu/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: `solve.js` returns byte-for-byte
what makefun-diff returns for every input, and runs about 5× faster on the
practice set (measured locally, CPU time).

## What it does

`run({ old, new })` produces make.fun's own patch of the two texts: the same
line splitting (cut after every `\n`, a `\r` is part of its line, a last line
without `\n` is a line too), the same common prefix/suffix trim, the same
Myers greedy search (furthest point per diagonal, deletion preferred over
insertion on ties, no edge pruning), and the same hunk format (3 context
lines, hunks merged within 6 lines, `%` after a line with no trailing
newline).

## How it is faster

The reference keeps one heap object per path on every diagonal and rebuilds
linked-list edit histories; this version keeps the same search but stores
only the furthest X of every diagonal at every depth in one reusable flat
typed array (Uint16 when the texts fit, else Int32) and recovers the edit
script by backtracking with the identical tie-break, so the path it finds is
exactly the reference's. Line comparisons in the snakes go through a cheap
filter hash (first 8 code units + length); hash-equal lines are always
verified against the real strings, so the hash can never change the answer.

## Layout

- `solve.js` — dependency-free ES module exporting `run(input)`.
- `main.ts` — the harness driver: reads `/input/cases.json`, answers each
  case with `run`, writes `/output/answers.json` (Node 22 stdlib only).
- `package.json` — `{"type": "module"}`.

## Run it

```sh
node main.ts
```

Outside a container, `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` stand in
for `/input` and `/output`.
