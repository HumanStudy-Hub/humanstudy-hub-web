import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import BlogToc from "@/components/BlogToc";
import { type BlogPost, blogPosts, blogSections, findBlogPost, headingId, readBlogMarkdown } from "@/lib/blog-posts";
import styles from "../blog.module.css";

type BlogPostProps = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return blogPosts.map(post => ({ slug: post.slug }));
}

export async function generateMetadata({ params }: BlogPostProps): Promise<Metadata> {
  const post = findBlogPost((await params).slug);
  return post ? {
    title: `${post.title} | HumanStudy Hub`,
    description: post.description,
    ...(post.source?.links.length === 1 ? { alternates: { canonical: post.source.links[0].href } } : {}),
  } : {};
}

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node && typeof node === "object" && "props" in node) {
    return textOf((node.props as { children?: ReactNode }).children);
  }
  return "";
}

const components: Components = {
  h2: ({ children }) => <h2 id={headingId(textOf(children))}>{children}</h2>,
  // A paragraph holding only an image becomes the figure itself.
  p: ({ node, children }) => {
    const only = node?.children.length === 1 ? node.children[0] : undefined;
    if (only?.type === "element" && only.tagName === "img") return <>{children}</>;
    return <p>{children}</p>;
  },
  img: ({ src, alt, title }) => (
    <figure className={title === "cover" ? styles.cover : styles.figure}>
      {/* eslint-disable-next-line @next/next/no-img-element -- images are pre-sized static files */}
      <img src={typeof src === "string" ? src : undefined} alt={alt ?? ""} loading="lazy" />
    </figure>
  ),
  a: ({ href, children }) => {
    if (href?.startsWith("/") || href?.startsWith("#")) return <Link href={href}>{children}</Link>;
    return <a href={href}>{children}</a>;
  },
};

function SourceNote({ source }: { source: NonNullable<BlogPost["source"]> }) {
  const [only] = source.links;
  if (source.links.length === 1) {
    return <p id="original" className={styles.source}>Originally published on <a href={only.href}>{source.site}</a>.</p>;
  }
  return (
    <p id="original" className={styles.source}>
      Originally published on {source.site} as {["two", "three", "four"][source.links.length - 2] ?? source.links.length} posts:{" "}
      {source.links.map((link, index) => (
        <span key={link.href}>
          {index > 0 ? (index === source.links.length - 1 ? " and " : ", ") : null}
          <a href={link.href}>{link.title ?? link.href}</a>
        </span>
      ))}
      .
    </p>
  );
}

export default async function BlogPostPage({ params }: BlogPostProps) {
  const post = findBlogPost((await params).slug);
  if (!post) notFound();

  const markdown = await readBlogMarkdown(post.slug);
  const sections = blogSections(markdown);
  const hasToc = sections.length >= 3;

  return (
    <div className={styles.postPage}>
      <article className={`${styles.post} ${hasToc ? styles.hasToc : ""} ${post.contentsOnly ? styles.contentsOnly : ""}`}>
        <header className={styles.postHeader}>
          <Link href="/blog" className={styles.back}>← All posts</Link>
          <p className={styles.kicker}>Notes from our research</p>
          <h1>{post.title}</h1>
          <p className={styles.postMeta}>
            <span>{post.authors}</span>
            <time dateTime={post.date}>{post.dateLabel}</time>
            {post.source?.links.length === 1 ? (
              <a className={styles.originalLink} href={post.source.links[0].href}>Original post ↗</a>
            ) : post.source ? (
              <a className={styles.originalLink} href="#original">Original posts ↓</a>
            ) : null}
          </p>
        </header>
        {hasToc ? <BlogToc sections={sections} /> : null}
        <div className={styles.body}>
          <Markdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
            {markdown}
          </Markdown>
          {post.source ? <SourceNote source={post.source} /> : null}
        </div>
      </article>
      <div className={styles.postEnd}>
        <Link href="/blog">← All posts</Link>
      </div>
    </div>
  );
}
