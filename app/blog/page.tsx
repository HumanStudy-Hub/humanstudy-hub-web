import type { Metadata } from "next";
import Link from "next/link";
import { blogPosts } from "@/lib/blog-posts";
import styles from "./blog.module.css";

export const metadata: Metadata = {
  title: "Blog | HumanStudy Hub",
  description: "Notes from the HumanStudy-Hub team on simulating people with LLMs, calibrating agents, and reproducible human studies.",
};

export default function BlogPage() {
  return (
    <div className={styles.listPage}>
      <header className={styles.listHeader}>
        <div>
          <p className={styles.kicker}>Blog</p>
          <h1>Notes from our research</h1>
          <p className={styles.listIntro}>
            Essays by the HumanStudy-Hub team on simulating people with LLMs, calibrating agents, and making human studies reproducible.
          </p>
        </div>
        <Link className={styles.forumLink} href="/forum">Discuss on the Forum →</Link>
      </header>
      <div className={styles.entries}>
        {blogPosts.map(post => {
          const href = `/blog/${post.slug}`;
          return (
            <article key={post.slug} className={styles.entry}>
              <div>
                <p className={styles.entryMeta}>
                  <time dateTime={post.date}>{post.dateLabel}</time> · {post.authors}
                </p>
                <h2><Link href={href}>{post.title}</Link></h2>
                <p className={styles.entryDescription}>{post.description}</p>
                <Link className={styles.readLink} href={href}>Read the story ↗</Link>
              </div>
              {post.cover ? (
                <Link className={styles.entryArt} href={href} tabIndex={-1} aria-hidden="true">
                  {/* eslint-disable-next-line @next/next/no-img-element -- images are pre-sized static files */}
                  <img src={post.cover.src} width={post.cover.width} height={post.cover.height} alt="" loading="lazy" />
                </Link>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
