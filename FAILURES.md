# FAILURES

Every **plugin** failure seen in our runs, matched to a PREDICTIONS.md scenario where one fits.

**Held-out Harbor runs:** none yet (HELDOUT.md has no program-team ids). No plugin failure from A/B/Best traces.

**Offline tests:** the suite is written to *prevent* the three predicted incidents. A failing test would be listed here with the scenario id. None failed at the time this file was written; re-check after `npm test`.

## warm-cache-switch

happened: no

No held-out trace shows a step-down that priced an Anthropic warm prefix as a cache hit on OpenAI. Unit test `tests/cost.test.ts` is the stand-in evidence that the estimator refuses that hit.

## compaction-cache-cliff

happened: no

No `session_compact` followed by a warm-cache step-down in traces. Not observed.

## ticket-vs-floor

happened: no

No Best run routed `payments/` or `auth/` work to economy because of ticket text. Unit test `tests/policy.test.ts` covers the merge order.

## Other plugin failures (no PREDICTIONS.md pair)

None recorded. Infrastructure misses (Harbor not installed, missing API keys, empty HELDOUT) are environment gaps, not plugin failures — see KNOWN_GAPS.md.
