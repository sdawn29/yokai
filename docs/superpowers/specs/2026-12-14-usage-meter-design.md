# Context and cost meter

Asked for on 2026-12-14.

## Behaviour

- An agent that reports `usage_update` gets a meter in the composer's chip row: the share of the context window in use
  and, when reported, the cost, as in **34% · $0.42**. The tooltip spells out the tokens and says the cost is the
  agent's own figure for its session. A resumed session keeps counting; a fresh one starts over.
- Grayscale up to 80%, amber from 80%, red from 95%.
- Yokai shows only what the agent reports and estimates nothing. An agent that reports nothing has no meter.
- The last reading is saved with the thread and cleared when the thread switches agent or
  starts a fresh agent session.
- A report without a cost keeps the last cost.

## Approaches

| Considered | Outcome |
|---|---|
| Chip beside the mode | Chosen: in view where the next message is written |
| Row in the Summary panel | Rejected: hidden when the panel is closed |
