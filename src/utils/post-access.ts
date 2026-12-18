// 文章访问控制（frontmatter `access`）构建期支撑。
// 行为与 `password` 密码文章对齐：列表/归档/RSS 照常展示标题与元信息，
// 仅正文在构建期用每篇随机密钥 AES-256-GCM 加密 —— 密文写 public/vault/<slug>.json
// （随构建进入 dist，不含密钥），密钥与授权名单写 functions/api/_post-access-manifest.gen.ts
// （仅 Function 可读，gitignore）。客户端凭统一登录会话向 /api/post-access 换取密钥后本地解密，
// 无权者拿不到密钥，正文不出现在任何静态产物中。
//
//   access: login        —— 登录即可解锁
//   access: [a, b@x.com] —— 仅名单内用户（匹配 username/email，admin 放行）

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type PostAccessData = {
	access?: "login" | string[];
};

export function isLoginRequired(data: PostAccessData): boolean {
	return data.access === "login";
}

export function isUserRestricted(data: PostAccessData): boolean {
	return Array.isArray(data.access) && data.access.length > 0;
}

/** 需要走加密门禁的文章（两种模式都要） */
export function isAccessGated(data: PostAccessData): boolean {
	return isLoginRequired(data) || isUserRestricted(data);
}

const VAULT_DIR = path.resolve("public/vault");
const MANIFEST_FILE = path.resolve(
	"functions/api/_post-access-manifest.gen.ts",
);

type VaultFile = { html: string };
type ManifestEntry = {
	mode: "login" | "users";
	users?: string[];
	key: string;
};
type Manifest = Record<string, ManifestEntry>;

// 每篇密钥进程内缓存；dev 下模块重载即整体重置，vault 与 manifest 随重新渲染重写。
const keys = new Map<string, Buffer>();
const manifest: Manifest = {};

// 本模块随首个相关页面渲染被加载（content-utils 静态引入，构建必然触达），此时上一轮
// 构建的产物还在 —— 先清空，保证 manifest/vault 不累积已删除文章的陈旧条目。
// manifest 必须无条件落一份（哪怕是空的）：functions/api/post-access.ts 静态 import 它，
// 站点没有任何受限文章时缺了这份文件会让 Pages Functions 打包失败。
try {
	fs.rmSync(VAULT_DIR, { recursive: true, force: true });
} catch {
	/* 忽略 */
}
persistManifest();

function persistManifest() {
	fs.mkdirSync(path.dirname(MANIFEST_FILE), { recursive: true });
	// 生成 TS 模块而非 JSON：Pages Functions 与 node --experimental-strip-types 都能直接 import
	fs.writeFileSync(
		MANIFEST_FILE,
		`// 自动生成于构建期（src/utils/post-access.ts），勿手改；含密钥，已 gitignore\nconst manifest = ${JSON.stringify(manifest)} as Record<string, { mode: "login" | "users"; users?: string[]; key: string }>;\n\nexport default manifest;\n`,
	);
}

function getPostKey(slug: string): Buffer {
	let key = keys.get(slug);
	if (!key) {
		key = crypto.randomBytes(32);
		keys.set(slug, key);
	}
	return key;
}

/**
 * vault 文件名 = sha256(slug + key) 前 16 位 hex：
 * 1) 纯 ASCII —— CF Pages 不收录非 ASCII 文件名的静态资产（中文 slug 的密文曾因此从未上线）；
 * 2) 含密钥指纹 —— 每次构建密钥重新随机，URL 随之变化，
 *    浏览器/边缘缓存的旧密文永远不会和新密钥撞在一起。
 * 客户端不自己计算：页面占位卡构建期直接输出 vaultSrc。
 */
function vaultFile(slug: string, key: Buffer): string {
	const name = crypto
		.createHash("sha256")
		.update(slug)
		.update(key)
		.digest("hex")
		.slice(0, 16);
	return path.join(VAULT_DIR, `${name}.json`);
}

/**
 * 加密文章正文 HTML 并登记授权信息（文章页渲染时调用）。
 * password 与 access 可叠加：传入的 html 已含 PasswordProtect 的二次密保壳。
 * 返回 vault 文件名（/vault/<name>），供页面占位卡输出 data-vault-src。
 */
export function sealPostHtml(
	slug: string,
	html: string,
	access: NonNullable<PostAccessData["access"]>,
): string {
	const key = getPostKey(slug);
	const cipherIv = crypto.randomBytes(12);
	const cipher = crypto.createCipheriv("aes-256-gcm", key, cipherIv);
	const ct = Buffer.concat([
		cipher.update(html, "utf8"),
		cipher.final(),
		cipher.getAuthTag(),
	]);
	const filename = path.basename(vaultFile(slug, key));
	fs.mkdirSync(VAULT_DIR, { recursive: true });
	fs.writeFileSync(
		vaultFile(slug, key),
		JSON.stringify({
			html: `${cipherIv.toString("base64")}.${ct.toString("base64")}`,
		} satisfies VaultFile),
	);
	manifest[slug] = {
		mode: access === "login" ? "login" : "users",
		users:
			access === "login"
				? undefined
				: access.map((u) => u.trim().toLowerCase()).filter(Boolean),
		key: key.toString("base64"),
	};
	persistManifest();
	return `/vault/${filename}`;
}
