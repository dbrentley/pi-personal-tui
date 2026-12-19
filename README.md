# Pi Personal TUI

A two-row footer for [Pi](https://pi.dev/) on Windows and Linux. See your session, context budget, and active model at a glance. GPT activity and weekly ChatGPT usage fit on the same two rows.

```text
~ • Project • Writing 6.4s                       90% 2d4h (1)
~0.0%/164k · max 262k                   (openai) gpt-example
```

## Install

With Pi and Git installed, run this in your terminal. No GitHub login is required.

```sh
pi install git:github.com/dbrentley/pi-personal-tui
```

Start Pi or run `/reload` in an existing session. Tested with Pi 1.10.0.

If you already use a custom footer or the standalone weekly meter, disable it first. This package replaces the default footer and includes its own `/weekly` command.

## Read the footer

- **Top left:** Working directory, Git branch, and session name. On GPT models, the current activity and elapsed time appear here while a request or tool runs, then disappear.
- **Top right:** `90% 2d4h (1)` means 90% of the weekly allowance remains, the window resets in 2 days and 4 hours, and the account has one reset credit. A credit may not be usable yet.
- **Bottom left:** `~0.0%/164k · max 262k` shows approximate usage against the compaction budget, followed by the model's full context window.
- **Bottom right:** Model and thinking level, plus the provider when space permits.

## Optional ChatGPT usage meter

For a paid ChatGPT subscription, run `/login openai-codex` in Pi with the same account you use for GPT. You can keep your current model. Run `/weekly` to refresh the meter and see the reset time in your local time zone.

The meter uses Pi's local OAuth credentials to request usage directly from `https://chatgpt.com/backend-api/wham/usage` every two minutes. This unofficial endpoint may change. The countdown updates locally once a minute. The extension does not save credentials or make extra model calls.

Switching to an API-key model or another provider hides the meter and stops polling. The rest of the footer works without a ChatGPT login.

## Update

```sh
pi update --extension git:github.com/dbrentley/pi-personal-tui
```

Run `/reload` in Pi to load the update.

## Tests

With Pi packages available to Node's module resolver, run `node --experimental-strip-types test.mjs` (Node 22.24+). Tests use mock data only.
