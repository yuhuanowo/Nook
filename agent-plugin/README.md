# Nook companion plugin

Loaded by the companion's Claude Agent SDK session (`plugins: [{ type: "local", path: "agent-plugin" }]`).
Each folder under `skills/` is an SDK skill the companion can run, and the student can start with
a slash command in the composer (`/計畫` sends `/nook:plan`). The skills use Nook's own tools
(`mcp__nook__*`) and subagents; they never touch files or a shell (those tools are off).
