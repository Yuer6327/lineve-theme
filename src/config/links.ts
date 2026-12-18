export interface FriendLink {
  name: string;
  url: string;
  description: string;
  avatar?: string;
  // avatar 支持三种格式：
  // 1. 外部链接：以 http:// 或 https:// 开头
  // 2. public 目录：以 / 开头，如 /assets/images/avatar-placeholder.png
  // 3. 本地路径：相对于 src 目录
}

// 示例友链：请替换为你自己的友链列表。
export const friendLinks: FriendLink[] = [
  {
    name: "Example Friend",
    url: "https://example.com/",
    description: "示例友链，请替换",
    avatar: "/assets/images/avatar-placeholder.png",
  },
];
