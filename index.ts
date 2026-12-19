// Two-row footer adapted from Ada's goal.ts, without goal management or progress widgets.
import { SettingsManager, type ExtensionAPI, type ExtensionContext, type Theme, type ReadonlyFooterDataProvider } from '@earendil-works/pi-coding-agent';
import { truncateToWidth, visibleWidth } from '@earendil-works/pi-tui';
import { relative, resolve, sep, isAbsolute } from 'node:path';
import weekly from './weekly.ts';
import { trackActivity } from './activity.ts';

/** Use Pi's own settings resolver so this gauge follows model/project overrides. */
export function getContextBudget(
	usage: ReturnType<ExtensionContext["getContextUsage"]>,
	model: ExtensionContext["model"],
	settings: Parameters<typeof SettingsManager.inMemory>[0] = {},
) {
	const window = usage?.contextWindow ?? model?.contextWindow ?? 0;
	const compaction = SettingsManager.inMemory({ compaction: settings?.compaction }).getCompactionSettings(model);
	const limit = compaction.enabled ? Math.max(0, window - compaction.reserveTokens) : window;
	const tokens = usage?.tokens;
	const known = typeof tokens === "number" && Number.isFinite(tokens) && tokens >= 0 && window > 0;
	const percent = known ? limit > 0 ? Math.min(100, tokens / limit * 100) : 100 : undefined;
	return { auto: compaction.enabled, window, limit, percent };
}

export default function (pi: ExtensionAPI) {
	weekly(pi);
	let repaint: (() => void) | undefined;
	const activity = trackActivity(pi, () => repaint?.());
	/** Token formatting that matches pi's built-in footer exactly. */
	const fmtTokens = (n: number): string => {
		const value = Math.max(0, Math.round(n));
		if (value < 1_000) return String(value);
		if (value < 10_000) return `${(value / 1_000).toFixed(1)}k`;
		if (value < 1_000_000) return `${Math.round(value / 1_000)}k`;
		if (value < 10_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
		return `${Math.round(value / 1_000_000)}M`;
	};
	/** `~/workplace`-style cwd, matching the built-in footer's home shortening. */
	const displayCwd = (cwd: string): string => {
		const home = process.env.HOME || process.env.USERPROFILE;
		if (!home) return cwd;
		const rel = relative(resolve(home), resolve(cwd));
		if (rel === "") return "~";
		if (rel === ".." || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return cwd;
		return `~${sep}${rel}`;
	};


	const sanitizeStatusText = (text: string): string => text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim();
	const renderFooterLines = (width: number, ctx: ExtensionContext, theme: Theme, footerData: ReadonlyFooterDataProvider): string[] => {
		const dim = (text: string) => theme.fg("dim", text);

		let basePath = displayCwd(ctx.sessionManager.getCwd());
		const branch = footerData.getGitBranch();
		if (branch) basePath = `${basePath} (${branch})`;
		const sessionName = ctx.sessionManager.getSessionName();
		if (sessionName) basePath = `${basePath} • ${sessionName}`;

		const status = activity();
		const firstLine = dim(sanitizeStatusText(basePath)) + (status ? dim(' • ') + theme.fg('accent', status) : '');


		const contextUsage = ctx.getContextUsage();
		const contextWindow = contextUsage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
		let contextText: string, contextValue = 0;
		try {
			const budget = getContextBudget(contextUsage, ctx.model, pi.getSettings());
			const percent = budget.percent === undefined ? "?" : `~${budget.percent.toFixed(1)}`;
			contextText = `${percent}%/${fmtTokens(budget.limit)} · max ${fmtTokens(budget.window)}`;
			contextValue = budget.percent ?? 0;
		} catch {
			// Never present an invented compaction threshold when settings cannot resolve.
			contextText = `?%/? · max ${fmtTokens(contextWindow)}`;
		}
		const coloredContext = contextValue > 90 ? theme.fg("error", contextText) : contextValue > 70 ? theme.fg("warning", contextText) : dim(contextText);

		const statsWidth = visibleWidth(contextText);

		const modelId = ctx.model?.id ?? "no-model";
		let rightSide = modelId;
		if (ctx.model?.reasoning) {
			const level = ctx.thinkingLevel ?? "off";
			rightSide = level === "off" ? `${modelId} • thinking off` : `${modelId} • ${level}`;
		}
		if (footerData.getAvailableProviderCount() > 1 && ctx.model) {
			const withProvider = `(${ctx.model.provider}) ${rightSide}`;
			if (statsWidth + 2 + visibleWidth(withProvider) <= width) rightSide = withProvider;
		}
		const otherStatuses = Array.from(footerData.getExtensionStatuses().entries())
			.filter(([key]) => !key.startsWith('strata-progress'))
			.sort(([a], [b]) => Number(b === 'openai-weekly') - Number(a === 'openai-weekly') || a.localeCompare(b))
			.map(([, text]) => sanitizeStatusText(text));
		const row = (left: string, right: string): string => {
			if (!right || width < 4) return truncateToWidth(left, width, dim("…"));
			const fittedRight = truncateToWidth(right, Math.floor(width * 0.6), dim("…"));
			const fittedLeft = truncateToWidth(left, Math.max(0, width - visibleWidth(fittedRight) - 2), dim("…"));
			const padding = " ".repeat(Math.max(2, width - visibleWidth(fittedLeft) - visibleWidth(fittedRight)));
			return `${fittedLeft}${padding}${fittedRight}`;
		};
		return [row(firstLine, otherStatuses.join(dim(" · "))),
			row(coloredContext, dim(rightSide))];
	};

  pi.on('session_start', (_, ctx) => {
    if (ctx.mode !== 'tui') return;
    ctx.ui.setFooter((tui, theme, data) => {
      const draw = () => tui.requestRender();
      repaint = draw;
      const unsubscribe = data.onBranchChange(draw);
      return {
        dispose() { unsubscribe(); if (repaint === draw) repaint = undefined; },
        invalidate() {},
        render: (width: number) => renderFooterLines(width, ctx, theme, data),
      };
    });
  });
}
