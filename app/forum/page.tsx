import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import ArrowRight from "@/components/ArrowRight";
import folio from "@/components/folio-page.module.css";
import { forumPosts } from "@/lib/forum-posts";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Forum | HumanStudy Hub",
  description: "Discuss human behavior, research methods, and AI with the HumanStudy community.",
  alternates: { canonical: "/forum" },
};

export default function ForumPage() {
  return (
    <div className={folio.page}>
      <header className={styles.forumHeader} aria-labelledby="forum-title">
        <div className={styles.intro}>
          <h1 id="forum-title">Community forum</h1>
          <p>What happened when you ran the study? Bring a result, a question about a method, or an idea for the next experiment.</p>
          <a className={folio.button} href="https://forum.humanstudy-hub.com/">Join the discussion <ArrowRight /></a>
        </div>
        <Image src="/exhibit/starfields/consensus.webp" alt="" width={1050} height={700}
          sizes="(max-width: 720px) 100vw, 620px" className={styles.voices} />
      </header>

      <section aria-labelledby="featured-title" className={styles.featured}>
        <h2 id="featured-title">Featured posts</h2>
        <div className={styles.articles}>
          {forumPosts.map(post => (
            <article key={post.slug} className={styles.article}>
              <p className={styles.byline}>{post.author} · <time dateTime={post.date}>{post.dateLabel}</time></p>
              <h3><Link href={`/forum/${post.slug}`}>{post.title} <ArrowRight /></Link></h3>

              <p className={styles.description}>{post.description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
