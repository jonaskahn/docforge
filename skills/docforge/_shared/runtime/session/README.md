# Session runtime

Shared on-disk state that lets parallel writers work without losing context
or redoing work. `session_pack` is a paired Python/JS public command with
launchers in [`runtime/cli/`](../cli/README.md); both engines read and write
the same files byte-for-byte (`tests/test_diagrams_parity.py`).

## Load this when

- The plan gate has passed and writing is about to fan out → `init`, then
  one `card put` per document.
- Spawning a worker → its whole prompt is: *"Read
  `.docforge/session/context.json` and `cards/<id>.json`, then do the
  task."*
- A worker starts or restarts → `resume` first; skip when it says so.
- Before a graph query → `cache get`; after it → `cache put`.
- Scheduling → `waves` (each wave runs at full host width).

## Scripts

| Script | js/py | Kind | Purpose |
|---|---|---|---|
| `session_pack` | both | CLI | `init` / `context` / `card` / `result` / `resume` / `cache` / `waves` / `status` |

## Layout

```text
.docforge/session/
├── context.json          frozen once by the orchestrator (hash-checked)
├── cards/<doc-id>.json   execution card: the worker's whole brief
├── results/<doc-id>.json result contract: summary ≤ 5 lines + claims/gaps
└── evidence/<key>.json   cache keyed by path + symbol + git blob hash
```

## Rules

- **Writers:** only the orchestrator writes `context.json` and cards. A
  worker writes only its own result and evidence entries. Every write is
  atomic (temp file + rename), so concurrent workers cannot corrupt each
  other. `.docforge/manifest.json` is never touched here and stays serial.
- **Frozen context:** an edited `context.json` fails its hash check. A
  re-plan runs `init --force`, which makes every older result stale.
- **Resume:** a result is reused only when it is `generated`, was produced
  under the current context and card hashes, and its artifact exists on
  disk. A changed card means the work is redone, never silently skipped.
- **One writer per file:** two cards with the same target fail `waves`. So
  do unknown dependencies and cycles.
- **Paths:** card paths must be repository-relative. Absolute paths and
  `..` are rejected.

```sh
python3 runtime/cli/python/session_pack.py init   --repo . --from plan-context.json
python3 runtime/cli/python/session_pack.py card put --repo . --id arch --from card-arch.json
python3 runtime/cli/python/session_pack.py waves  --repo .
python3 runtime/cli/python/session_pack.py resume --repo . --id arch
python3 runtime/cli/python/session_pack.py cache get --repo . --path src/api.py --symbol create_order --blob <sha>
python3 runtime/cli/python/session_pack.py status --repo .
```
