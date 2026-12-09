import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";

export type BlogPost = {
  slug: string;
  title: string;
  authors: string;
  date: string;
  dateLabel: string;
  description: string;
  cover?: { src: string; width: number; height: number; alt: string };
  /** Where the post first appeared. Several links when this post merges several originals. */
  source?: { site: string; links: { href: string; title?: string }[] };
  /** Section headings appear only in the contents list, not in the text. */
  contentsOnly?: true;
};

// Newest first. The Markdown for each post lives in content/blog/<slug>.md.
export const blogPosts: readonly BlogPost[] = [
  {
    slug: "what-are-we-simulating",
    title: "What are we simulating when we simulate with an LLM?",
    authors: "Xuan Liu, Haojian Jin",
    date: "2026-11-29",
    dateLabel: "November 29, 2026",
    description: "We see simulation as a bridge from the mental model to the real system, with three parts: elicitation, acting and generalization.",
    cover: { src: "/blog/what-are-we-simulating/bridge.jpg", width: 2000, height: 953, alt: "Simulation drawn as a bridge from the mental model to the system." },
    source: { site: "Xuan Liu\u2019s blog", links: [{ href: "https://xuanl17.github.io/blog/what-are-we-simulating.html" }] },
  },
  {
    slug: "beyond-human-likeness-preserving-the-human-trace",
    contentsOnly: true,
    title: "Beyond Human Likeness: Preserving the Human Trace",
    authors: "Yuanjun Feng",
    date: "2026-11-09",
    dateLabel: "November 9, 2026",
    description: "A reflection on preserving human choices and contributions when AI can imitate human behavior.",
    cover: { src: "/blog/covers/beyond-human-likeness-preserving-the-human-trace.svg", width: 1200, height: 630, alt: "A fingerprint whose ridges dissolve into rows of data." },
    source: { site: "the HumanStudy Forum", links: [{ href: "https://forum.humanstudy-hub.com/posts/6RCpqzAsG8bnsYNgC/beyond-human-likeness-preserving-the-human-trace" }] },
  },
  {
    slug: "reproducible-human-studies",
    contentsOnly: true,
    title: "Making Human Studies as Reproducible as Open-Source Code",
    authors: "Xuan Liu",
    date: "2026-03-10",
    dateLabel: "March 10, 2026",
    description: "Toward frictionless reproducibility in human studies: share an experiment, run it again, and build on it.",
    cover: { src: "/blog/covers/reproducible-human-studies.svg", width: 1200, height: 630, alt: "A study written like code, with branches for a rerun, a pilot with new wording, and agents as participants." },
    source: { site: "Xuan Liu\u2019s blog", links: [{ href: "https://xuanl17.github.io/blog/reproducible-human-studies.html" }] },
  },
  {
    slug: "calibrating-agent-behavior",
    title: "Calibrating Agents for Quantifiable, Reproducible Behavior",
    authors: "Xuan Liu",
    date: "2025-09-23",
    dateLabel: "September 23, 2025",
    description: "The same character description can produce different behavior across models. How CoBRA measures and calibrates agent behavior, so the same behavior can be reproduced on any model.",
    cover: { src: "/blog/covers/calibrating-agent-behavior.svg", width: 1200, height: 630, alt: "Three models start at different scores and are calibrated to the same target, through specify, measure, adjust and measure again." },
    source: {
      site: "Xuan Liu\u2019s blog",
      links: [
        { href: "https://xuanl17.github.io/blog/implicit-agent-behavior.html", title: "Can Implicit Language Reliably Control Agent Behavior?" },
        { href: "https://xuanl17.github.io/blog/calibrating-agent-behavior.html", title: "Calibrating Agents for Quantifiable, Reproducible Behavior" },
      ],
    },
  },
  {
    slug: "hallucination-social-intelligence",
    contentsOnly: true,
    title: "Hallucination Is the Root of Social Intelligence: An Evolutionary View of LLM Agents",
    authors: "Xuan Liu",
    date: "2025-04-17",
    dateLabel: "April 17, 2025",
    description: "If all we want is a correct answer, hallucination is a bug. If we want social intelligence, part of it may be a feature.",
    cover: { src: "/blog/hallucination-social-pair.jpg", width: 1254, height: 628, alt: "Two-panel comic: hallucination marked as a bug, then agents and people getting along, marked as a feature." },
    source: { site: "Xuan Liu\u2019s blog", links: [{ href: "https://xuanl17.github.io/blog/hallucination-social-intelligence.html" }] },
  },
];

export function findBlogPost(slug: string) {
  return blogPosts.find(post => post.slug === slug);
}

export function readBlogMarkdown(slug: string) {
  return readFile(path.join(process.cwd(), "content", "blog", `${slug}.md`), "utf8");
}

export function headingId(text: string) {
  return text.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** Section headings for the table of contents: every `## ` heading except References. */
export function blogSections(markdown: string) {
  return [...markdown.matchAll(/^## (.+)$/gm)]
    .map(match => match[1].trim())
    .filter(text => text !== "References")
    .map(text => ({ id: headingId(text), text }));
}
