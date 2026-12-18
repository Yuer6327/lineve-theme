/** 分类清单：既是 ProjectCategory 的类型来源，也决定 projects 页面各区块的展示顺序。 */
const CATEGORY_LIST = ["Studies", "Tools", "Games"] as const;

export type ProjectCategory = (typeof CATEGORY_LIST)[number];

/** 未填写 category 的项目统一归入此兜底分类，固定排在最末 */
export const OTHER_CATEGORY: "Others" = "Others";

export type ProjectGroupCategory = ProjectCategory | typeof OTHER_CATEGORY;

export const CATEGORY_ORDER: readonly ProjectGroupCategory[] = [
	...CATEGORY_LIST,
	OTHER_CATEGORY,
];

export interface Project {
	name: string;
	description: string;
	category?: ProjectCategory;
	published: Date;
	url?: string;
	github?: string;
	image?: string;
	tags?: string[];
	pinned?: boolean;
	post?: string;
}

export interface ProjectGroup {
	category: ProjectGroupCategory;
	projects: Project[];
}

// 示例项目：请替换为你自己的项目。
export const projects: Project[] = [
	{
		name: "Example Project",
		description: "一个示例项目，替换成你的作品说明",
		category: "Tools",
		published: new Date("2025-01-01"),
		url: "https://example.com/your-project",
		github: "https://github.com/your-name/your-project",
		image: "/assets/images/sample-cover.png",
		tags: ["Astro", "Theme"],
		pinned: true,
	},
];

export function getSortedProjects(list: Project[] = projects): Project[] {
	return [...list].sort((a, b) => {
		const pinA = a.pinned ? 1 : 0;
		const pinB = b.pinned ? 1 : 0;
		if (pinA !== pinB) return pinB - pinA;
		const demoA = a.url ? 1 : 0;
		const demoB = b.url ? 1 : 0;
		if (demoA !== demoB) return demoB - demoA;
		return b.published.getTime() - a.published.getTime();
	});
}

/**
 * 先按置顶/演示/时间排序，再按 CATEGORY_ORDER 分组。
 * 未填写 category 的项目一律归入末尾的 "Others"；空分类会被剔除。
 */
export function groupProjects(list: Project[] = projects): ProjectGroup[] {
	const sorted = getSortedProjects(list);
	return CATEGORY_ORDER.map((category) => ({
		category,
		projects: sorted.filter(
			(project) => (project.category ?? OTHER_CATEGORY) === category,
		),
	})).filter((group) => group.projects.length > 0);
}
