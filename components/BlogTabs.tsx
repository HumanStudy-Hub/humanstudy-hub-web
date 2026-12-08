import Link from "next/link";
import styles from "./blog-tabs.module.css";

const tabs = [
  { id: "posts", label: "Posts", href: "/blog" },
  { id: "forum", label: "Forum", href: "/forum" },
] as const;

/** The two parts of the Blog section: the team's posts and the community Forum. */
export default function BlogTabs({ current }: { current: (typeof tabs)[number]["id"] }) {
  return (
    <nav aria-label="Blog sections" className={styles.tabs}>
      {tabs.map(tab => (
        <Link
          key={tab.id}
          href={tab.href}
          className={styles.tab}
          aria-current={tab.id === current ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
