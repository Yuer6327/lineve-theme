import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, "..");
const distDir = join(rootDir, "node_modules", "mermaid", "dist");

/**
 * Mermaid 13 使用 ESM 按需分包（mermaid.esm.min.mjs + chunks/）：
 * - 入口只有 ~33KB，具体图类型的渲染代码按首次用到的类型再加载；
 * - 产物放在版本化目录 public/mermaid/<version>/ 下：不同版本的入口与无哈希语义 chunk 名天然隔离，
 *   因此 _headers 对 /mermaid/* 可安全设置 immutable 一年缓存，不会新旧 chunk 混用。
 * 只拷贝入口实际可达的 .mjs 依赖闭包（约 230 个小文件），不搬未压缩的调试 chunk。
 */
function collectReachableMjs(entryRel) {
  const seen = new Set([entryRel]);
  const queue = [entryRel];
  while (queue.length) {
    const cur = queue.shift();
    const code = readFileSync(join(distDir, cur), "utf8");
    const dirPosix = posix.dirname(cur);
    // 若出现任何包含 .mjs 且带 ${} 插值的模板字符串路径（如 `chunks/${x}.mjs` 或 new URL(`...mjs`, import.meta.url)），
    // 静态正则抓不全，直接报错提醒人工处理
    if (/`[^`]*\.mjs[^`]*\$\{|`[^`]*\$\{[^`]*\.mjs/.test(code)) {
      throw new Error(`Unsupported template-literal .mjs path in ${cur}; update scripts/copy-mermaid.js`);
    }
    const refs = [
      ...code.matchAll(/["'](\.[^"']*\.mjs)["']/g),
      ...code.matchAll(/["'](chunks\/[^"']+\.mjs)["']/g),
    ].map((m) => m[1]);
    for (const r of refs) {
      const target = r.startsWith("chunks/") ? r : posix.normalize(posix.join(dirPosix, r));
      // 引用存在但不在 chunks 目录中（例如未来版本引用 dist 根或其它外部文件）时立即报错，
      // 不要静默漏拷导致线上动态 import 404
      if (!existsSync(join(distDir, target))) {
        throw new Error(`Mermaid chunk reference not found in dist: ${target} (referenced from ${cur})`);
      }
      if (!target.startsWith("chunks/") && target !== entryRel) {
        throw new Error(`Mermaid chunk reference outside expected directory: ${target} (referenced from ${cur})`);
      }
      if (!seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return seen;
}

try {
  const mermaidPkg = JSON.parse(readFileSync(join(rootDir, "node_modules", "mermaid", "package.json"), "utf8"));
  const version = mermaidPkg.version;
  if (!version || !/^\d+\.\d+\.\d+/.test(version)) {
    throw new Error(`Invalid mermaid version in package.json: ${version}`);
  }

  // mermaid-render.js 按 MERMAID_VERSION 常量拼入口 URL，必须与实际拷贝版本一致
  const renderScriptPath = join(rootDir, "public", "mermaid-render.js");
  const renderScript = readFileSync(renderScriptPath, "utf8");
  const versionMatch = renderScript.match(/const MERMAID_VERSION\s*=\s*"([^"]+)"/);
  if (!versionMatch || versionMatch[1] !== version) {
    throw new Error(
      `public/mermaid-render.js MERMAID_VERSION (${versionMatch ? versionMatch[1] : "missing"}) does not match installed mermaid version (${version})`,
    );
  }

  if (!existsSync(join(distDir, "mermaid.esm.min.mjs"))) {
    throw new Error("node_modules/mermaid/dist/mermaid.esm.min.mjs not found");
  }

  const outDir = join(rootDir, "public", "mermaid", version);
  // 清掉整个 public/mermaid 目录，避免旧版本目录或旧的非版本化目录残留
  rmSync(join(rootDir, "public", "mermaid"), { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  // 清理 Mermaid 11 遗留的单文件脚本（若旧工作区残留）
  rmSync(join(rootDir, "public", "mermaid.min.js"), { force: true, maxRetries: 3, retryDelay: 100 });
  mkdirSync(outDir, { recursive: true });

  const entryRel = "mermaid.esm.min.mjs";
  const files = collectReachableMjs(entryRel);
  for (const rel of files) {
    const dst = join(outDir, rel);
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(join(distDir, rel), dst);
  }

  console.log(`✓ Mermaid v${version} ESM copied to public/mermaid/${version} (${files.size} files)`);
} catch (error) {
  console.error("✗ Failed to copy mermaid:", error.message);
  // 拷贝失败必须让构建失败,否则 dist 会静默缺 vendor 文件(2026-11 审查 R3-B NOTE)
  process.exitCode = 1;
}
