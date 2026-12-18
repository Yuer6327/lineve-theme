# 参与贡献

感谢你愿意改进「Lineve」主题。这个项目基于 [Fuwari](https://github.com/saicaca/fuwari)（MIT 许可），欢迎提交问题反馈、文档修正和代码改进。

## 先了解项目边界

- 本仓库是**纯静态前端主题**：博客内容在构建时生成静态 HTML，不包含账号、评论、留言板等后端服务。
- 前端与后端的边界、可选功能的接入方式见 [docs/roadmap.md](docs/roadmap.md)。
- 主题的配色、排版和交互以「安静、清晰、以阅读为中心」为原则：不新增花哨的动画、阴影、渐变或多余的颜色。

## 提交 Issue

提交 Bug 或建议前，请先搜索已有 Issue，避免重复。一个好的 Issue 应包含：

1. **发生了什么**：一句话描述问题，附上截图或录屏（如果有）。
2. **怎么复现**：浏览器、操作系统、屏幕宽度、深浅主题；必要时给出最小示例文章或配置片段。
3. **期望结果**：你原本以为会怎样。
4. **构建环境**：Node.js、pnpm 版本（运行 `node -v` 与 `pnpm -v`）。

请不要在 Issue 里粘贴任何密钥、令牌、邮箱、真实域名或未公开文章内容。贴配置时把个人信息替换成 `example` 之类的占位值。

## 本地开发

环境要求：Node.js 22.23.4 或更高（推荐 24 LTS）和 pnpm 9（`package.json` 锁定的版本为 `pnpm@9.14.4`）。

```bash
pnpm install
pnpm dev        # 本地预览，默认 http://localhost:4321
pnpm build      # 生产构建，输出到 dist/
```

常用检查命令：

```bash
# 注：本导出版本的 package.json 暂未提供 check/type-check/lint/format 脚本（见 docs/roadmap.md）
pnpm build      # 必须能零环境变量通过
```

修改代码时请遵守：

- 不在仓库里提交 `dist/`、`.astro/`、`.env`、`.env.local` 或任何本机缓存目录。
- 不新增依赖；确需新增时，在 PR 里说明用途与体积影响。
- 面向访客的界面文案用简体中文、一句话、少用技术术语。
- 新功能要能在**没有配置任何后端**的情况下优雅降级：不报错、不卡住页面。
- 涉及外部网络请求时，必须同步更新 [docs/privacy-and-network.md](docs/privacy-and-network.md)。
- 不要破坏深色（默认）与浅色两套主题，也不要忽略 `prefers-reduced-motion: reduce`。
- 不要在示例文章、配置或截图中放入真实个人域名、昵称、邮箱或头像；请使用 `example.com`、`your-name` 这类占位内容。

## 提交 Pull Request

1. 从你的 fork 创建分支，例如 `fix/mobile-toc` 或 `docs/deploy-notes`。
2. 保持一次 PR 只做一件事；格式调整与功能改动分开提交。
3. 确认 `pnpm build` 成功，并在 1440px 与 390px 两种宽度、深色与浅色两套主题下检查改动页面没有横向溢出。
4. 在 PR 描述里写清楚：改了什么、为什么改、如何验证、截图（界面改动）。
5. 提交信息建议用简洁的中文或英文祈使句，例如 `fix: 修复窄屏目录遮挡正文`。

### 推送前检查提交邮箱

Git 提交记录里会公开作者邮箱。请把本仓库的提交邮箱设置为 GitHub 提供的 noreply 邮箱，避免真实邮箱出现在公开历史中：

```bash
git config user.email "<你的 GitHub 用户名>@users.noreply.github.com"
```

（也可以在 GitHub 账户设置里找到并开启「Keep my email addresses private」。）

## 关于仓库同步与合并

- 本仓库的内容由维护者的源仓库自动导出同步，请不要在这里做大范围的文件移动或重命名。
- 社区 PR 会在这里正常审阅并合并，并保留你的提交署名。
- 合并后，维护者会把同样的改动移植回源仓库，所以下一次同步不会覆盖你的修改。
- 改动越小、越集中，越容易被采纳；建议一个 PR 只解决一件事。

## 文档与许可

- 文档放在 `README.md` 与 `docs/`。修改配置项或部署方式时，请同步更新对应文档。
- 提交贡献即表示你同意以本项目的 MIT 许可发布你的改动。
- 保留上游 Fuwari 的版权声明与许可文本，不要删除或替换 `LICENSE` 中的原有内容。
