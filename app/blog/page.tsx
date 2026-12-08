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
        <p className={styles.kicker}>Notes from our research</p>
        <h1 className="sr-only">Blog</h1>
        <p className={styles.listIntro}>
          Essays by the HumanStudy-Hub team. For questions and discussion, visit the <Link href="/forum">Forum</Link>.
        </p>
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
