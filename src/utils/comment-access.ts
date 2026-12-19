// 受限文章（access / password）评论区是否启用（纯静态主题版本）。
//
// 始终返回 false：受限文章的评论读写需要服务端按文章路径做授权校验（例如自建评论代理
// 对 COMMENT_GET / COMMENT_SUBMIT 鉴权），纯静态主题不包含这部分，因此不为受限文章
// 输出评论区。只有在你自行实现了服务端授权后，才可以在自己的副本里改写这个函数。
export function restrictedCommentsEnabled(
	_accessGated: boolean,
	_hasPasswordProtection: boolean,
): boolean {
	return false;
}

// 受限文章解锁后是否有可揭示的区块（解锁提示 + 模板占位）。
// 纯静态主题版既没有文章反应区、也不输出受限文章评论区，解锁后没有可揭示的内容，
// 因此返回 false：文章页不渲染「解锁后可见…」提示与空占位区域。
export function restrictedExtrasEnabled(
	_accessGated: boolean,
	_hasPasswordProtection: boolean,
): boolean {
	return false;
}
