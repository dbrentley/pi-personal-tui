import assert from 'node:assert/strict';
import { setImmediate as tick } from 'node:timers/promises';
import setup from './index.ts';
import { visibleWidth } from '@earendil-works/pi-tui';

const handlers = {}, statuses = new Map();
const gpt = { provider: 'openai', id: 'gpt-test', contextWindow: 262144 };
const codex = { ...gpt, provider: 'openai-codex' };
let footer, requests = 0, oauth = true, plan = 'plus';
const token = Buffer.from(JSON.stringify({'https://api.openai.com/auth':{chatgpt_account_id:'mock'}})).toString('base64url');
const ctx = {
  mode: 'tui', model: gpt,
  modelRegistry: { isUsingOAuth: () => oauth, getModelsOfType: () => [codex], getApiKeyForProvider: () => `.${token}.` },
  ui: {
    theme: { fg: (_, t) => t },
    setStatus: (key, value) => value ? statuses.set(key, value) : statuses.delete(key),
    setFooter(factory) {
      footer = factory({ requestRender() {} }, this.theme, {
        onBranchChange: () => () => {}, getGitBranch: () => '', getAvailableProviderCount: () => 2,
        getExtensionStatuses: () => statuses,
      });
    },
  },
  sessionManager: { getCwd: () => process.env.HOME || process.env.USERPROFILE, getSessionName: () => 'Demo' },
  getContextUsage: () => ({ tokens: 0 }),
};
setup({ on: (event, fn) => (handlers[event] ??= []).push(fn), registerCommand() {},
  getSettings: () => ({ compaction: { enabled: true, reserveTokens: 98304 } }) });
function emit(event, data = {}) { for (const fn of handlers[event]) fn(data, ctx); }
function select(model) { ctx.model = model; emit('model_select', { model }); }
globalThis.fetch = async () => {
  requests++;
  return Response.json({plan_type: plan, rate_limit:{primary_window:{limit_window_seconds:604800,used_percent:10,reset_at:Date.now()/1000+187200}},rate_limit_reset_credits:{available_count:1}});
};
const line = () => footer.render(160)[0];
emit('session_start'); await tick();
assert.match(line(), /Demo +90% 2d4h \(1\)$/);
assert.match(footer.render(90)[1], /^~0.0%\/164k · max 262k/);
emit('before_provider_request'); assert.match(line(), /Demo • Waiting/);
for (const [type, phase] of [['thinking_delta','Thinking'],['text_delta','Writing'],['toolcall_delta','Preparing tool']]) {
  emit('message_update',{assistantMessageEvent:{type,delta:'test'}}); assert(line().includes(phase));
}
emit('message_end',{message:{role:'assistant',usage:{input:100,output:80,cacheRead:900,cacheWrite:0,reasoning:20}}});
assert.match(line(), /100 read · 900 cached \(90.0%\) · 80 out \(20 reasoning\)/);
for (const width of [20,40,60,80,120,160]) {
  const rows = footer.render(width); assert.equal(rows.length,2); assert(rows.every(r=>visibleWidth(r)<=width));
}
emit('tool_execution_start',{toolCallId:'1',toolName:'bash'}); assert.match(line(), /Running bash/);
emit('tool_execution_end',{toolCallId:'1'}); assert.match(line(), /Last/);
select({provider:'strata',id:'local'}); assert.equal(statuses.size,0); assert(!line().includes('Last'));
oauth=false; select(gpt); await tick(); assert.equal(requests,1);
oauth=true; plan='free'; select(codex); await tick(); assert.equal(statuses.size,0);
plan='plus'; select(codex); await tick(); assert.match(line(), /90%/);
select(gpt); select({provider:'local',id:'gpt-test'}); await tick(); assert.equal(statuses.size,0);
emit('session_shutdown'); footer.dispose(); console.log('Footer, activity, quota and model switches passed.');
