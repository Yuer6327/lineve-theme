/**
 * Based on the discussion at https://github.com/expressive-code/expressive-code/issues/153#issuecomment-2282218684
 *
 * 《起句》改版：语言名从右上角的彩色胶囊改成左上角一行 10px 灰字。
 * 普通框架与终端框架都显示；带标题的框架已经有标题，不再重复。
 */
import { definePlugin, type ExpressiveCodePlugin } from "@expressive-code/core";

export function pluginLanguageBadge(): ExpressiveCodePlugin {
	return definePlugin({
		name: "Language Badge",
		baseStyles: () => `
      [data-language]::before {
        content: attr(data-language);
        position: absolute;
        z-index: 2;
        left: 22px;
        top: 12px;
        font-family: var(--font-ui);
        font-size: 10px;
        font-weight: 400;
        line-height: 1;
        letter-spacing: 0.1em;
        /* 浅色主题的代码块也是深色墨块：--muted 在它上面只有 3:1。
           用同两个代码 token 混出 4.5:1 以上的中性灰，悬停 / 完成态仍回到 --code-ink。 */
        color: color-mix(in srgb, var(--code-ink) 62%, var(--code-bg));
        background: none;
        border: 0;
        border-radius: 0;
        padding: 0;
        pointer-events: none;
      }
      .frame.has-title [data-language]::before {
        display: none;
      }
    `,
	});
}
