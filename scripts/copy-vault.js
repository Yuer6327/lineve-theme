// 把构建期渲染写入 public/vault 的访问门禁密文同步进 dist。
// astro build 对 public/ 的拷贝发生在页面渲染之前，而密文是渲染期才生成的，
// 所以必须在这里补拷；否则线上 fetch /vault/* 会命中 200 HTML fallback，
// 客户端 JSON 解析失败，门禁永远停在「无法验证访问权限」。
import { cpSync, existsSync, rmSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = join(__dirname, "..");

const src = join(rootDir, "public", "vault");
const dest = join(rootDir, "dist", "vault");

try {
  // 先清目标再拷：密钥每次构建随机重生成，旧指纹文件是陈旧产物，不残留
  rmSync(dest, { recursive: true, force: true });
  if (!existsSync(src)) {
    console.log("✓ No vault secrets to sync (no access-restricted posts)");
  } else {
    cpSync(src, dest, { recursive: true, force: true });
    console.log("✓ Vault ciphertexts synced to dist/vault");
  }
} catch (error) {
  console.error("✗ Failed to sync vault:", error.message);
  process.exitCode = 1;
}
