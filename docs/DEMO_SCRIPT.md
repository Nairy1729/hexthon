# Demo script

The full 6-minute script is written in master pass §4. This file starts with the break-glass list.

## Break-glass list

- Dev server unresponsive -> Ctrl+C, `pnpm dev`, reload. Data is in Postgres, nothing is lost.
  `pnpm demo:check` prints the server's heap and warns above 1.5 GB (1536 MB); restart before the demo when it does.
