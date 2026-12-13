export type PaperVersion = { version: string; date: string; dateLabel: string };

export type Paper = {
  slug: "humanstudy-program" | "humanstudy-bench";
  tag: string;
  status: string;
  title: string;
  arxivId: string;
  /** Newest first. Add a line here when a new version is posted to arXiv. */
  versions: [PaperVersion, ...PaperVersion[]];
  deck: string;
  summary: string;
};

export const papers: Paper[] = [
  {
    slug: "humanstudy-program",
    tag: "HumanStudy Program",
    status: "Preprint",
    deck: "Run published studies.",
    title: "Executable Human Study Programs with Silicon Participants",
    arxivId: "2611.11969",
    versions: [{ version: "v1", date: "2026-11-09", dateLabel: "November 9, 2026" }],
    summary:
      "Reconstructs a human study from its paper as an executable program that researchers can review, adapt, and run with silicon participants — to understand a published study, prototype a new one, or study agent behavior.",
  },
  {
    slug: "humanstudy-bench",
    tag: "HumanStudy Bench",
    status: "Preprint",
    deck: "Score agent decisions.",
    title: "HumanStudy-Bench: Towards AI Agent Design for Participant Simulation",
    arxivId: "2602.00685",
    versions: [
      { version: "v2", date: "2026-08-29", dateLabel: "August 29, 2026" },
      { version: "v1", date: "2026-01-31", dateLabel: "January 31, 2026" },
    ],
    summary:
      "Replays published human-subject experiments with AI agents and scores how closely they match the human findings, to compare models and agent designs.",
  },
];

export const arxivUrl = (paper: Paper, version?: string) => `https://arxiv.org/abs/${paper.arxivId}${version ?? ""}`;

export const latestVersion = (paper: Paper) => paper.versions[0];

/** "August 2026" from the latest version's date. */
export function latestMonth(paper: Paper) {
  const [year, month] = latestVersion(paper).date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}
