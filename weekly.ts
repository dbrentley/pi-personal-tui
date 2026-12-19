import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

import { isGPT } from './activity.ts';

const provider = 'openai-codex';
const login = 'Run /login openai-codex in Pi, then /weekly. OpenAI Codex is a separate sign-in from OpenAI. Use the same ChatGPT account.';
const interval = 120_000;

function countdown(reset: number) {
  const minutes = Math.ceil((reset * 1000 - Date.now()) / 60000);
  if (minutes <= 0) return 'resetting';
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d${hours % 24}h`;
  return hours ? `${hours}h${minutes % 60}m` : `${minutes}m`;
}

type Window = { limit_window_seconds?: number; used_percent?: number; reset_at?: number };
type Limits = { primary_window?: Window; secondary_window?: Window };

export default function (pi: ExtensionAPI) {
  let timer: ReturnType<typeof setInterval> | undefined;
  let clock: ReturnType<typeof setInterval> | undefined;
  let generation = 0;
  let pending: Promise<string> | undefined;
  let request: AbortController | undefined;
  function eligible(ctx: ExtensionContext, model = ctx.model) {
    return ctx.mode === 'tui' && !!model && isGPT(model) && ctx.modelRegistry.isUsingOAuth(model);
  }

  async function update(ctx: ExtensionContext, id: number): Promise<string> {
    function show(text: string, color: 'success' | 'warning' | 'error' | 'dim', detail = text) {
      if (id === generation) {
        clearInterval(clock);
        ctx.ui.setStatus('openai-weekly', text ? ctx.ui.theme.fg(color, text) : undefined);
      }
      return detail;
    }
    try {
      const registry = ctx.modelRegistry;
      const model = registry.getModelsOfType('chat', provider)[0];
      if (!model) return show('unavailable', 'dim', 'Pi could not find the OpenAI Codex provider.');
      if (!registry.isUsingOAuth(model)) return show('/login openai-codex', 'dim', login);
      const token = await registry.getApiKeyForProvider(provider);
      if (!token) return show('auth error', 'warning', 'Pi could not refresh OpenAI Codex credentials. ' + login);
      if (id !== generation) return 'Model changed.';
      const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
      const account = claims['https://api.openai.com/auth']?.chatgpt_account_id;
      if (!account) return show('account unavailable', 'warning', 'OpenAI Codex returned no ChatGPT account ID.');
      request = new AbortController();
      const response = await fetch('https://chatgpt.com/backend-api/wham/usage', {
        headers: { Authorization: `Bearer ${token}`, 'ChatGPT-Account-Id': account, Accept: 'application/json' },
        redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
      });
      if (response.status === 401) return show('unauthorized', 'warning', 'OpenAI rejected the usage request (HTTP 401) despite the Codex login.');
      if (!response.ok) return show('unavailable', 'dim', `OpenAI usage request returned HTTP ${response.status}.`);
      const data = await response.json();
      const plan = data.plan_type ?? claims['https://api.openai.com/auth']?.chatgpt_plan_type;
      if (!plan || /^(free|guest|unknown)$/i.test(plan)) {
        if (id === generation) clearInterval(timer);
        return show('', 'dim', 'No paid ChatGPT plan detected.');
      }
      const limits: Limits = data.rate_limit;
      const week = [limits?.primary_window, limits?.secondary_window].find(w => w?.limit_window_seconds === 604800);
      const used = week?.used_percent;
      if (typeof used !== 'number' || !Number.isFinite(used) || used < 0 || used > 100) {
        return show('unavailable', 'dim', 'OpenAI did not report a weekly percentage for this account.');
      }
      const left = Math.round((100 - used) * 100) / 100;
      const reset = week?.reset_at;
      const count = data.rate_limit_reset_credits?.available_count;
      const hasCount = Number.isSafeInteger(count) && count >= 0;
      const color = left < 20 ? 'error' : left < 50 ? 'warning' : 'success';
      function render() {
        const percent = ctx.ui.theme.fg(color, `${left}%`);
        const time = reset ? ` ${countdown(reset)}` : '';
        ctx.ui.setStatus('openai-weekly', `${percent}${time}${hasCount ? ` (${count})` : ''}`);
      }
      if (id === generation) {
        clearInterval(clock);
        render();
        if (reset) {
          clock = setInterval(render, 60_000);
          clock.unref();
        }
      }
      const when = reset ? ` · Resets ${new Date(reset * 1000).toLocaleString()}` : '';
      return `OpenAI weekly: ${left}% left${when}${hasCount ? ` · Reset credits: ${count}` : ''}`;
    } catch {
      return show('unavailable', 'dim', 'Could not read OpenAI usage. Retry with /weekly.');
    }
  }

  function refresh(ctx: ExtensionContext) {
    const id = generation;
    return pending ??= update(ctx, id).finally(() => { if (generation === id) pending = undefined; });
  }
  function stop() {
    generation++;
    clearInterval(timer);
    clearInterval(clock);
    request?.abort();
    request = undefined;
    pending = undefined;
  }
  function start(ctx: ExtensionContext, model = ctx.model) {
    stop();
    if (ctx.mode !== 'tui') return;
    ctx.ui.setStatus('openai-weekly', undefined);
    if (!eligible(ctx, model)) return;
    void refresh(ctx);
    timer = setInterval(() => void refresh(ctx), interval);
    timer.unref();
  }
  pi.on('session_start', (_, ctx) => start(ctx));
  pi.on('model_select', (event, ctx) => start(ctx, event.model));
  pi.on('session_shutdown', stop);
  pi.registerCommand('weekly', {
    description: 'Refresh OpenAI weekly percentage and show local reset time',
    handler: async (_, ctx) => {
      if (!eligible(ctx)) return ctx.ui.notify('Weekly usage is hidden outside OpenAI subscription GPT models.', 'info');
      ctx.ui.notify(await refresh(ctx), 'info');
    },
  });
}
