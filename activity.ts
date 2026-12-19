import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

export function isGPT(model: ExtensionContext['model']) {
  return !!model && ['openai', 'openai-codex'].includes(model.provider) && /^gpt(?:-|\d)/i.test(model.id);
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const count = (n: number) => n.toLocaleString('en-US');

export function trackActivity(pi: ExtensionAPI, repaint: () => void) {
  let enabled = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let call: { start: number; phase: string; first?: number; chars: number } | undefined;
  const tools = new Map<string, { name: string; start: number }>();
  let last = '';

  function sync() {
    if (!call && !tools.size) {
      clearInterval(timer);
      timer = undefined;
    } else if (!timer) {
      timer = setInterval(repaint, 250);
      timer.unref();
    }
    repaint();
  }
  function settle() {
    tools.clear();
    call = undefined;
    sync();
  }
  function reset(active: boolean) {
    enabled = active;
    last = '';
    settle();
  }
  pi.on('session_start', (_, ctx) => reset(ctx.mode === 'tui' && isGPT(ctx.model)));
  pi.on('model_select', (e, ctx) => reset(ctx.mode === 'tui' && isGPT(e.model)));
  pi.on('session_shutdown', () => reset(false));
  pi.on('agent_settled', settle);
  function begin() {
    call = { start: performance.now(), phase: 'Waiting', chars: 0 };
    sync();
  }
  pi.on('before_provider_request', () => { if (enabled) begin(); });
  pi.on('message_start', ({ message }) => {
    if (enabled && message.role === 'assistant' && !call) begin();
  });
  pi.on('message_update', ({ assistantMessageEvent: e }) => {
    if (!call) return;
    if (e.type !== 'thinking_delta' && e.type !== 'text_delta' && e.type !== 'toolcall_delta') return;
    if (!e.delta) return;
    const phase = e.type === 'thinking_delta' ? 'Thinking' : e.type === 'text_delta' ? 'Writing' : 'Preparing tool';
    const changed = phase !== call.phase;
    call.phase = phase;
    call.first ??= performance.now();
    call.chars += e.delta.length;
    if (changed) repaint();
  });
  pi.on('message_end', ({ message: m }) => {
    if (!enabled || m.role !== 'assistant' || !call) return;
    const elapsed = seconds(performance.now() - call.start);
    const first = call.first === undefined ? '' : ` · first ${seconds(call.first - call.start)}`;
    if (m.stopReason === 'aborted' || m.stopReason === 'error') {
      last = `${m.stopReason === 'error' ? 'Error' : 'Stopped'} · ${elapsed}`;
    } else {
      const { input, output, cacheRead, cacheWrite, reasoning } = m.usage;
      const total = input + cacheRead + cacheWrite;
      const cache = total ? ` · ${count(cacheRead)} cached (${(100 * cacheRead / total).toFixed(1)}%)` : '';
      last = `Last ${elapsed} · ${count(input)} read${cache} · ${count(output)} out${reasoning ? ` (${count(reasoning)} reasoning)` : ''}${first}`;
    }
    call = undefined;
    sync();
  });
  pi.on('tool_execution_start', (e) => {
    if (!enabled) return;
    tools.set(e.toolCallId, { name: e.toolName.replace(/[^\w.-]/g, '').slice(0, 40), start: performance.now() });
    sync();
  });
  pi.on('tool_execution_end', (e) => { if (tools.delete(e.toolCallId)) sync(); });

  return () => {
    const now = performance.now();
    const tool = tools.values().next().value;
    if (tool) return `Running ${tool.name}${tools.size > 1 ? ` +${tools.size - 1}` : ''} · ${seconds(now - tool.start)}`;
    if (!call) return last;
    // Visible deltas only. OpenAI doesn't stream exact token counters.
    const ms = call.first === undefined ? 0 : now - call.first;
    const speed = ms >= 500 ? ` · ~${Math.round(call.chars * 250 / ms)} tok/s` : '';
    return `${call.phase} · ${seconds(now - call.start)}${speed}`;
  };
}
