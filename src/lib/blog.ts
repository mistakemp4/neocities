import { getCollection } from 'astro:content';

export const BLOG_PAGE_SIZE = 3;

// which /blog/N/ page lists the post at this index of getSortedBlogPosts()
export function blogPageFor(index: number): number {
	return Math.floor(index / BLOG_PAGE_SIZE) + 1;
}

export async function getSortedBlogPosts() {
	const posts = (await getCollection('blog')).toSorted(
		(a, b) => b.data.date.valueOf() - a.data.date.valueOf(),
	);
	return posts;
}

// plain-text start of a post: markdown & html stripped, cut at a word
export function excerpt(body: string | undefined, length: number): string {
	const text = (body ?? '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/^\s{0,3}(?:>\s?)+/gm, '')
		.replace(/^\s{0,3}(#{1,6}|[-*+]|\d+\.)\s+/gm, '')
		.replace(/(\*\*|__|~~|`|\*)/g, '')
		// _italics_, but not snake_case or 0_0
		.replace(/(^|[\s(])_(?=\S)|(?<=\S)_(?=[\s).,!?]|$)/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
	if (text.length <= length) return text;
	const cut = text.slice(0, length);
	const space = cut.lastIndexOf(' ');
	return `${space > 0 ? cut.slice(0, space) : cut}...`;
}

export function formatDate(date: Date): string {
	const monthNumber = date.getMonth();
	const day = date.getDate();
	const year = date.getFullYear();

	const months = [
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December',
	];

	const month = months[monthNumber];

	return `${month} ${day}, ${year}`;
}
