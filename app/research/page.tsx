import type { Metadata } from "next";
import PaperCover from "./PaperCover";
import Link from "next/link";
import styles from "@/components/folio-page.module.css";
import PaperVersions from "./PaperVersions";
import { latestMonth, latestVersion, papers } from "./papers";

export const metadata: Metadata = {
  title: "Research · HumanStudy-Hub",
  description: "The papers behind HumanStudy-Hub: executable human study programs and HumanStudy-Bench.",
};

export default function ResearchPage() {
  return (
    <div className={styles.page}>
      <h1 className="mb-9">Research</h1>
      <ul className="grid gap-6">
        {papers.map((paper) => (
          <li key={paper.slug}>
            <article className="grid items-center gap-8 rounded-[2px] bg-[var(--site-surface)] p-5 sm:p-8 lg:grid-cols-2 lg:gap-12">
              <div className="min-w-0">
                <PaperCover slug={paper.slug} />
              </div>
              <div className="min-w-0 px-1 pb-2 lg:px-0 lg:pb-0">
                <div className="flex flex-wrap gap-x-3 text-[13px] text-[var(--site-muted)]">
                  <span className="text-[var(--site-accent)]">{paper.tag}</span>
                  <span aria-hidden="true">·</span>
                  <span>{paper.status} · {latestVersion(paper).version}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={latestVersion(paper).date}>{latestMonth(paper)}</time>
                </div>
                <h2 className="mt-4 !text-[26px] !leading-[1.25] tracking-[-0.01em] sm:!text-[28px] lg:!text-[clamp(24px,2.34vw,28px)]">
                  <Link href={`/research/${paper.slug}`} className="hover:text-[var(--site-accent)]">
                    {paper.title}
                  </Link>
                </h2>
                <p className={`mt-4 font-[family-name:var(--site-font-serif)] text-[17px] leading-[1.65] text-[var(--site-muted)] ${styles.paperDeck}`}>
                  {paper.deck}
                </p>
                <PaperVersions paper={paper} className="mt-6 max-w-md" />
                <Link
                  href={`/research/${paper.slug}`}
                  aria-label={`Read more about ${paper.title}`}
                  className="mt-6 inline-flex min-h-11 items-center gap-2 text-sm text-[var(--site-accent)] underline-offset-4 hover:underline"
                >
                  Read more <span aria-hidden="true">→</span>
                </Link>
              </div>
            </article>
          </li>
        ))}
      </ul>
    </div>
  );
}
