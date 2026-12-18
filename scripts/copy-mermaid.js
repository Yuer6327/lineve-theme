import { copyFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, "..");

try {
  copyFileSync(
    join(rootDir, "node_modules", "mermaid", "dist", "mermaid.min.js"),
    join(rootDir, "public", "mermaid.min.js")
  );
  console.log("✓ Mermaid copied to public folder");
} catch (error) {
  console.error("✗ Failed to copy mermaid:", error.message);
  // 拷贝失败必须让构建失败,否则 dist 会静默缺 vendor 文件(2026-11 审查 R3-B NOTE)
  process.exitCode = 1;
}
