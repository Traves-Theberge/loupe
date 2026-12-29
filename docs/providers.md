# Loupe provider runtime

This file is the adapter between one set of Loupe skills and the host that loaded
them. Follow it before running a command or resolving another Loupe skill.

## Plugin root

Call the directory containing `plugin.json`, `scripts/`, and `skills/`
`<loupe-root>`.

- **Claude Code:** use the absolute value of `CLAUDE_PLUGIN_ROOT`.
- **GitHub Copilot:** use the plugin directory reported by `copilot plugin list`
  or `/plugin`, or infer it from the loaded `skills/<name>/SKILL.md` path
  (two levels above that file).
- **Google Antigravity:** infer it from the loaded
  `skills/<name>/SKILL.md` path (two levels above that file). `PLUGIN_ROOT` is
  also exported to Loupe plugin processes.

In prose, `<loupe-root>` is a placeholder to replace with that absolute path;
do not execute a literal command containing angle brackets. Use the host's
native file and shell tools.

## Skills and requests

- **Claude Code:** the five public skills are `/loupe:1-start`,
  `/loupe:2-research`, `/loupe:3-design`, `/loupe:4-check`, and
  `/loupe:5-build`. `$ARGUMENTS` is the text passed to a slash command.
- **GitHub Copilot:** load the public skill as `/1-start`, `/2-research`,
  `/3-design`, `/4-check`, or `/5-build`, or ask for it in plain language.
  Treat the rest of the user's request as the arguments.
- **Antigravity:** load the same skills as `/1-start`, `/2-research`,
  `/3-design`, `/4-check`, or `/5-build`, or ask in plain language. Treat the
  rest of the user's request as the arguments.

All hosts can route a plain-language request to a hidden Loupe skill. A hidden
skill may be loaded by the agent but is not presented as a user-facing command.
When a skill says `Use loupe:<name>` or `load loupe:<name>`, use the host's skill
loader on `skills/<name>/SKILL.md`; do not require a namespaced slash command.

If a host has not substituted `$ARGUMENTS`, ignore the literal token and use
the user's request and current conversation as the request.

## Host tools

Map instructions to the host's native equivalent:

| Loupe instruction | Claude Code | GitHub Copilot | Antigravity |
| --- | --- | --- | --- |
| Read files or images | `Read` | file/read or workspace tools | `read_file` |
| Run Loupe scripts | `Bash` | shell/terminal tools | `run_command` |
| Edit files | `Edit` / `Write` | edit/apply tools | `edit_file` / `write_file` |
| Find files or text | `Glob` / `Grep` | search tools | search or `run_command` |
| Ask the user | `AskUserQuestion` | `ask_user` when available | `ask_question` |
| Load a Loupe skill | `Skill` | native skill tool/loader | read the skill file |
| Delegate a Loupe worker | `Agent` with `loupe:worker` | a Copilot agent task when available; otherwise run the stages in the current session | `invoke_subagent` with `agents/worker.md` |

Use the closest available operation rather than changing the workflow. If the
host has no structured question or subagent operation, use a short numbered
question or finish the bounded stage in the current session.

## Showing Loupe

- **Antigravity:** prefer the Loupe side pane.
- **Orca:** use the Loupe panel when the integration is available.
- **GitHub Copilot:** start `gallery.mjs .loupe --standalone` in the
  background, then open its printed address in the host's **Browser canvas**
  in the side panel. Use `/book` for onboarding/design, `/` for a review,
  `/app` for the app board, and keep the same canvas instance while the
  gallery stays on the same server. Do not merely print the URL when the
  Browser canvas tool is available.
- **Claude Code:** start `gallery.mjs .loupe --standalone` in the background
  and return the printed address. The browser gallery is the fallback on
  every host.

Run all Loupe commands from the user's project root unless a skill says
otherwise. Never use the plugin root as the user's working directory.

## Project profile

New projects use `.loupe/profile.json`, a provider-neutral file. Scripts still
read the legacy `.claude/loupe.json` path when no neutral profile exists.
If both exist, `.loupe/profile.json` wins. Do not write provider-specific
copies of the same settings.
