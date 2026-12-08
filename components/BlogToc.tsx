"use client";

import { useEffect, useState } from "react";
import styles from "@/app/blog/blog.module.css";

type Section = { id: string; text: string };

/** Short label for the contents list: the part before a colon, like the full title in the tooltip. */
function shortLabel(text: string) {
  const index = text.indexOf(": ");
  return index > 0 ? text.slice(0, index) : text;
}

export default function BlogToc({ sections }: { sections: Section[] }) {
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const headings = sections
      .map(section => document.getElementById(section.id))
      .filter((heading): heading is HTMLElement => heading !== null);
    const update = () => {
      let active: string | null = null;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top < 140) active = heading.id;
      }
      setCurrent(active);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [sections]);

  return (
    <nav className={styles.toc} aria-label="Contents">
      <p className={styles.tocLabel}>Contents</p>
      <ol>
        {sections.map(section => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              title={section.text}
              aria-current={current === section.id ? "location" : undefined}
            >
              {shortLabel(section.text)}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
