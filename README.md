# selu-agent-bring-shopping

Bring! shopping list skill for [Selu](https://github.com/selu-bot/selu).

The capability wraps [`bring-mcp`](https://github.com/florianwittkamp/bring-mcp): every
tool of `bring-mcp` is passed through under its own name, and one tool is added on top
that lets the Selu watch the lists on its own.

## What the Selu can watch

`manifest.yaml` declares a `proactivity` block (Selu's provider contract, version 1) with
one watcher, shown to each person under "What I watch" as **Your Bring! shopping lists** /
**Deine Bring!-Einkaufslisten**.

Selu polls the read-only tool `checkListChanges` (every 10 minutes at the fastest, every
2 hours at the slowest; Selu picks the pace). Each poll reads all lists and reports, per
list that changed since the last poll, one item:

- `added`: items newly waiting to be bought, with amount or kind
- `ticked_off`: items that were bought
- `removed_count`: items taken off without buying (Bring! no longer has their names)
- `to_buy`: everything waiting now
- `summary`: the same in short, without words of any language: `+ Eier (10) · ✓ Brot · −1`

Selu decides whether a change is worth telling. The first poll only takes stock.

Things to know:

- **Nothing is kept in the container.** What the lists looked like at the last poll
  travels as a `marker` that Selu stores as the watcher's cursor and hands back with the
  next call. It holds a short fingerprint per waiting item and no item or list names.
- **Bring! does not say who changed a list.** A change the user made in the Bring! app,
  or one the Selu made through this skill, is reported like anyone else's; the kind's
  description tells the Selu that such a change needs no mention.
- **A list that cannot be read fails the poll.** It is never reported as empty.

Called without `since`, `checkListChanges` simply returns every list with what is on it,
which is also the quickest way to answer "what's on the shopping list?" in chat.

## Tools are declared statically

Selu only watches through tools listed in `manifest.yaml`, and a capability with
`tool_source: dynamic` may not list any. So this skill no longer discovers its tools at
run time: `manifest.yaml` lists the tools of `bring-mcp`, each with a `risk` class
(`read`, `write`, `destructive`), and the Dockerfile pins the `bring-mcp` version they
were taken from.

When raising `BRING_MCP_NPM_VERSION`, compare the new version's `tools/list` with the
manifest and add, change or remove tools there. The tool names are kept as upstream
names them, so people keep their permission choices.

## How actions read

`i18n/de.yaml` and `i18n/en.yaml` word every changing tool for the approval request and,
with `done`, for the activity list once it ran ("Milch auf die Einkaufsliste gesetzt" /
"Added Milch to the shopping list"). A call that `bring-mcp` reports as failed is
returned to Selu as an error, so nothing is recorded as done that did not happen.

## Credentials

Runtime tool calls require per-user Bring credentials:

- `MAIL` -- the email address of the Bring! account (shown while typing)
- `PW` -- its password (masked)

Each has a `label` and a `description` in the manifest and in both `i18n` files; Selu
builds the form a person fills in from them.

These values are stored encrypted by Selu and injected only for invocation.

## Tests

```bash
npm ci
npm test
```

The tests check the manifest and the locale bundles against the rules the Selu server
applies, and run the watcher through the capability's RPC entry point against a fake
`bring-mcp` (`tests/fake-bring-mcp.js`). They never talk to Bring!. The release workflow
runs them before it builds anything.

## Notes

- This integration depends on upstream `bring-mcp` and the unofficial Bring API.
