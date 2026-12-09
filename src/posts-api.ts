import { change, postPath } from "./community-api";
import { categories, type Post } from "./sample-data";
import type { PostLabLinks, PostLabSelection } from "./lab-api";

export type Category = keyof typeof categories;

type StoredPost = {
  id: string;
  category: Category;
  title: string;
  body: string;
  createdAt: string;
  author: string | null;
  authorDisplayName?: string | null;
  likes: number;
  comments: number;
  views?: number;
  lab?: PostLabLinks;
};

const dateFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
});

export const postsApiEnabled = import.meta.env.VITE_ENABLE_POSTS_API === "true";

function toPost(post: StoredPost): Post {
  return {
    id: post.id,
    author: post.author,
    category: categories[post.category],
    title: post.title,
    desc: post.body,
    time: dateFormat.format(new Date(post.createdAt)),
    user: post.authorDisplayName ?? post.author ?? "익명",
    likes: post.likes,
    comments: post.comments,
    views: post.views,
    lab: post.lab,
    tags: [],
    icon: "🙂",
  };
}

export async function listPosts(signal: AbortSignal): Promise<Post[]> {
  const response = await fetch("/api/posts", { signal });
  if (!response.ok) throw new Error("게시글 목록을 불러오지 못했습니다.");
  const posts: StoredPost[] = await response.json();
  return posts.map(toPost);
}

export async function getPost(
  id: string,
  signal: AbortSignal,
): Promise<Post | null> {
  const response = await fetch(postPath(id), {
    signal,
  });
  if (response.status === 404 || response.status === 400) return null;
  if (!response.ok) throw new Error("게시글을 불러오지 못했습니다.");
  return toPost(await response.json());
}

export async function recordPostView(id: string): Promise<number> {
  const response = await change(postPath(id) + "/views", "POST");
  const { views }: { views: number } = await response.json();
  return views;
}

export async function createPost(
  category: Category,
  title: string,
  body: string,
  lab: PostLabSelection,
): Promise<Post> {
  const response = await change("/api/posts", "POST", { category, title, body, lab }, postErrors);
  return toPost(await response.json());
}

export async function updatePost(
  id: string,
  category: Category,
  title: string,
  body: string,
  lab: PostLabSelection,
): Promise<Post> {
  const response = await change(postPath(id), "PUT", { category, title, body, lab }, postErrors);
  return toPost(await response.json());
}

const postErrors = { 400: "제목·내용의 길이와 연결할 LAB 항목을 확인해 주세요." };
