<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- yunui:managed:start -->
## Use YunUI

For requests to build with YunUI, read `.agents/skills/yunui/SKILL.md` before writing UI.
Import and compose the installed components; use the catalogue and packaged
recipes identified in `.yunui/context.json`. Run `yunui doctor --strict`
and repair setup failures instead of approximating the design with new controls.
User instructions and this project's existing constraints take precedence.
<!-- yunui:managed:end -->
