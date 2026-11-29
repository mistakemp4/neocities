export interface SitemapEntry {
	href: string;
	label?: string;
	// tree parent, when it differs from the url parent
	parent?: string;
	note?: string;
	// not a file in src/pages (dynamic route or another site), always listed
	extra?: boolean;
	// lists the blog posts under this entry
	posts?: boolean;
}

// optional: names and order for the site map. pages missing here still show up.
export const sitemapEntries: SitemapEntry[] = [
	{ href: '/', label: 'home' },
	{ href: '/blog/1/', label: 'blog', extra: true, posts: true },
	{ href: '/blog/archive/', label: 'all posts', parent: '/blog/1/' },
	{ href: '/library/' },
	{ href: '/library/favs/' },
	{ href: '/library/media/', label: 'media log' },
	{ href: '/shrines/', parent: '/library/' },
	{ href: '/shrines/akechi/', label: 'the detective prince' },
	{ href: '/shrines/souyo/', label: 'the best ship in inaba' },
	{ href: '/shrines/eva/', label: 'the instrumentality of his soul' },
	{ href: '/library/quizzes/', label: 'web quizzes' },
	{
		href: '/library/p5-quiz/',
		label: 'persona 5 quiz',
		parent: '/library/quizzes/',
	},
	{
		href: '/library/seal-quiz/',
		label: 'seal quiz',
		parent: '/library/quizzes/',
	},
	{ href: '/library/tarot/', label: 'daily tarot' },
	{ href: '/library/tarot/cards/', label: 'all the tarot cards' },
	{ href: '/library/graphics/', label: 'site graphics' },
	{ href: '/library/projects/' },
	{ href: '/library/projects/poketwo/', label: 'Pokétwo spawn odds' },
	{ href: '/library/projects/yochan/', label: 'Yo-chan bot' },
	{ href: '/library/links/' },
	{ href: '/about/', label: 'about site' },
	{
		href: 'https://mistakemp4.atabook.org/',
		label: 'guestbook',
		note: 'atabook',
		extra: true,
	},
];
