---
name: creative-research
description: Research competitor ad videos on SocialPeta and translate observed hooks, proof and endings into original timecoded app creative plans. Use for research creative, soi doi thu or remake concepts.
---

Use video-ads-core for registry and plans. Identify the target by package, distinguish own ads from competitors, and verify claims on its actual listing.

For internal creatives, discover `zookeeper` with `mcp_list_servers`, then
`mcp_list_tools` on that server before calling it. Select only read operations
supported by the returned schema. Match the app by package or store ID, verify
account scope and date range, and distinguish ad IDs from creative and asset IDs.
Record provider, app, creative ID, network, dates and permitted local media
references. Do not persist authorization headers or temporary signed URLs in
plans. Deduplicate by asset ID within provider; keep placement history. Do not
launch or modify campaigns. If unavailable, report the missing connection or
permission rather than substituting competitor results for internal creatives.
Use SocialPeta separately for competitor benchmarks.

1. Discover MCP servers and list `socialpeta_mcp` tools before calling. Use `search_creatives` with a single competitor per query. Example for a US caller brief: `{"app_type":2,"keyword":["Truecaller"],"position":2,"geo":["USA"],"ads_type":[2],"duplicate_removal":1,"sort_field":"-days","page_size":20}`. Use `is_theater:1` for short dramas, `app_type:1` for games. Set requested UTC range with seen_begin/seen_end in seconds; default search is seven days. Do not assume a market from the example.
2. Record query, retrieval date, advertiser, ID, geo, network, observed dates and distribution metrics. Deduplicate assets across pages. Inspect actual media via available creative details or supplied files; separate copy-only results from watched references. If unavailable, report the gap, never fabricate scenes or ROAS.
3. For watched ads log opening, first proof, turning point and CTA with seconds. Group by mechanism. Rank by fit to actual product, distinctness and available footage. Do not republish competitor media, audio, identity or claims.
4. Create one plan per selected premise with `studio.py init`. Put research inside `references` as objects with `id`, `advertiser`, `query`, `observedAt`, `observations` (time and description), `hypothesis`, `adaptation`. Replace `shots` with original beats and owned or licensed sources. Keep competitor URLs out of `source`. Save research separately from the render folder. Return evidence and uncertainty alongside plans.

See `video-ads/research/findings.md` for the December 2026 CallApp / ReelShort
sample and misclassified control. Use `sample.py` with a local research folder
and the manifest to verify actual content before treating metadata as evidence.

Apply the video-ads-core cleanup checklist after review. Prefer streamed samples
and a compact contact sheet. Release only this run's disposable extractions;
preserve the manifest, rights, original sources and evidence cited in the report.
