# Patchbay pricing catalog

The pricing explorer reads the existing directory, the incremental research catalog and the verified pricing layer. The original directory and animated Cost Bench retain their existing bundles. The Rig link reads selections in the current browser and leaves the saved Rig untouched.

Update workflow

1. Review the research Markdown and mark only eligible, sourced JSONL product records as curated.
2. Run `node tools/import-research.mjs path/to/AI-Ecosystem-Research.md data/research-catalog.json`.
3. Review the diff, supplement verified publisher quotes in `data/pricing.json`, then run `node tools/render-pricing.mjs`.
4. Run `node --test tests/pricing.test.mjs` and the Chromium regression in `tests/pricing.browser.mjs` against a local static server.

An import never deletes existing catalog items. Registry-only discoveries are counted and held out. Amounts carry a currency, source date, plan type and billing basis. Annual totals are published annual bills. Model token direction, individual subscriptions, seats and usage meters stay separate. Currency conversions are dated estimates. Offer limits and model account requirements can affect the real cost. An unlisted price is unknown.
