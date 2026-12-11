import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import LeaderboardTable from "@/components/LeaderboardTable";
import styles from "@/components/folio-page.module.css";
import Image from "next/image";
import PaperCover from "../PaperCover";
import ProgramArticle from "../ProgramArticle";
import PaperVersions from "../PaperVersions";
import { arxivUrl, latestMonth, latestVersion, papers } from "../papers";

export function generateStaticParams() {
  return papers.map((paper) => ({ slug: paper.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const paper = papers.find((item) => item.slug === slug);
  return paper ? { title: `${paper.tag} · Research · HumanStudy-Hub`, description: paper.summary } : {};
}

export default async function ResearchPaperPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const paper = papers.find((item) => item.slug === slug);
  if (!paper) notFound();

  return (
    <div className={styles.page}>
      <article>
        <Link href="/research" className={styles.back}>← Research</Link>
        <header className="mt-6">
          <div className="flex flex-wrap gap-x-3 text-[13px] text-[var(--site-muted)]">
            <span className="text-[var(--site-accent)]">{paper.tag}</span>
            <span aria-hidden="true">·</span>
            <span>{paper.status} · {latestVersion(paper).version}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={latestVersion(paper).date}>{latestMonth(paper)}</time>
          </div>
          <h1 className="mt-4 !max-w-none">{paper.title}</h1>
          <p className={`mt-3 text-[var(--site-muted)] ${styles.paperDeck}`}>{paper.deck}</p>
          <div className="mx-auto max-w-2xl"><PaperCover slug={paper.slug} /></div>
          <p className="mt-8 font-[family-name:var(--site-font-serif)] text-[21px] leading-[1.7]">{paper.summary}</p>
          <a href={arxivUrl(paper)} target="_blank" rel="noopener noreferrer" className={`${styles.button} mt-8`}>
            Read the paper · arXiv {paper.arxivId}
          </a>
          <PaperVersions paper={paper} className="mt-8 max-w-md" />
        </header>

        {paper.slug === "humanstudy-program" && <ProgramArticle />}
      </article>

      {paper.slug === "humanstudy-bench" && (
        <div className="mt-16">
          <div className="mb-10 grid items-center gap-4 rounded-sm border border-[var(--site-line)] bg-[var(--site-surface)] p-4 sm:grid-cols-2">
            <Image src="/research/humanstudy-bench.jpg" width={1600} height={1404} alt="Human and agent effect sizes with marginal distributions." />
            <Image src="/research/humanstudy-bench-pas.jpg" width={997} height={905} alt="Distributions of probability alignment scores across four models." />
          </div>
          <LeaderboardTable />
        </div>
      )}
    </div>
  );
}
