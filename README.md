# Patchbay

A sourced wiring diagram of the AI toolchain: 65 models, coding agents, developer tools, skills, MCP servers and standards, 260 documented links between them, and 597 facts that each carry a grade (verified, estimate or unavailable), a source page and a check date.

This repository holds only the **production build** (static files served by GitHub Pages). It needs no account and has no analytics or tracking. Your comparison, rig and theme choice are kept in your own browser's `localStorage`.

The Community section (feedback, moderated reviews, voting, optional reviewer profiles) uses Hiprex Labs Arena, a separate service shared with Switchyard. The site contacts it only when you open reviews or the ballot, or send something. The privacy notice in that section says what is sent and how long it is kept.

## Views

Directory, Wiring (patch-panel graph with a route tracer), Compare, Rig builder, Cost bench (labelled simulation), Ledger (how much of the data is verified), and Community at the foot of every page.

## Hosting notes

GitHub Pages cannot set HTTP response headers, so the Content-Security-Policy is delivered in a `<meta>` tag. Directives that only work as headers (`frame-ancestors`, HSTS control, `X-Frame-Options`) are not set by the page itself; GitHub serves the site over HTTPS. The same build also ships with a stricter header set for hosts that allow one (see the project's `vercel.json`, kept in the source tree, not here).

## Data

Facts were collected on 15 December 2026 by reading vendor documentation, pricing pages, repositories and package registries. Treat anything older than a few weeks as a pointer to the source, not a replacement for it. Product names belong to their owners; this project is not affiliated with any vendor listed.
