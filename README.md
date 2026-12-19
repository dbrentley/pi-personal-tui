# Personal Pi TUI

One Pi package for Windows and Linux. Two footer rows, no extra widget.

```text
~ • Project • Writing · 6.4s · ~82 tok/s          90% 2d4h (1)
~0.0%/164k · max 262k                    (openai) gpt-example
```

## New machine

Install Pi (tested against 1.10.0) and give Git access to this private repository. For example, with GitHub CLI use `gh auth login` and `gh auth setup-git`. Then run:

```sh
pi install git:github.com/dbrentley/pi-personal-tui
```

Start Pi or run `/reload`. For a paid ChatGPT plan, run `/login openai-codex` with the same ChatGPT account used for OpenAI. This extra login reads usage; you can keep your existing model. `/weekly` refreshes and shows the local reset time. Run `pi update` in the shell and `/reload` in Pi for updates. Credentials, model choices and per-machine providers are not bundled.

## Existing installations

This package **includes** the weekly extension and owns the footer. Don't load two copies. Remove the standalone package with `pi remove git:github.com/dbrentley/pi-openai-weekly` or move loose `openai-weekly.ts` and `two-row-footer.ts` out of `~/.pi/agent/extensions/` before installing. If using Ada's `goal.ts`, set `"footerInline": false` in `~/.pi/agent/goal.json` (preserve other options) so it doesn't replace this footer. Strata's separate progress widget is not included.

## Behavior

- Path, branch, session, then activity. GPT via `openai` or `openai-codex` shows waiting, streamed reasoning when exposed, writing, tool activity, and last-call stats. Narrow terminals truncate the left side. `first` measures time to first nonempty streamed delta, not hidden model processing. Live speed estimates visible tokens from four characters per token; final counts come from Pi. Reasoning tokens are part of output. No prompts or tool arguments are stored.
- The right side shows weekly percentage, countdown and reset credits for subscription GPT with a paid plan. Other providers and API-key models clear the meter and stop polling. Plan detection uses the Codex login; use the same account. The unofficial `https://chatgpt.com/backend-api/wham/usage` endpoint is polled every two minutes; countdown updates locally each minute. No additional model calls.
- Bottom row: context used relative to the compaction budget, full context window, model and thinking level. These reflect local settings.

## Tests

With Pi packages available to Node's module resolver, run `node --experimental-strip-types test.mjs` (Node 22.24+). Mock data only.
