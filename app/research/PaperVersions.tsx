import { arxivUrl, type Paper } from "./papers";

/** Every arXiv version of a paper, newest first, each linking to that exact version. */
export default function PaperVersions({ paper, className = "" }: { paper: Paper; className?: string }) {
  return (
    <div className={className}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--site-muted)]">Versions</p>
      <ol className="mt-2 border-t border-[var(--site-line)]">
        {paper.versions.map((entry, index) => (
          <li key={entry.version} className="border-b border-[var(--site-line)]">
            <a
              href={arxivUrl(paper, entry.version)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${paper.tag} ${entry.version}, ${entry.dateLabel}, on arXiv`}
              className="group grid min-h-11 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 text-[14px] hover:text-[var(--site-accent)]"
            >
              <span className="font-mono text-[13px] text-[var(--site-accent)]">{entry.version}</span>
              <time dateTime={entry.date} className="text-[var(--site-muted)] group-hover:text-inherit">{entry.dateLabel}</time>
              <span className="flex items-center gap-3 text-[13px]">
                {index === 0 ? (
                  <span className="rounded-full border border-[var(--site-accent)] px-2 py-px text-[11px] text-[var(--site-accent)]">Latest</span>
                ) : null}
                <span aria-hidden="true">↗</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}
