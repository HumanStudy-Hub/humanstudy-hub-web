import { getDisciplineAtlas } from "@/lib/discipline-atlas";
import Link from "next/link";
import LibraryPreview from "@/components/LibraryPreview";
import PartnerUniversities from "@/components/PartnerUniversities";
import DesktopPreview from "@/components/DesktopPreview";
import StudyTimeline from "@/components/StudyTimeline";
import styles from "./page.module.css";

export const revalidate = 0;
export default async function Home() {
  const atlas = await getDisciplineAtlas();
  return <div className={styles.home}>
    <div className={styles.hero}><header><h1><span>Open infrastructure</span> <span>for <em>human-study research</em></span></h1>
      <p>Turn human studies into programs you and others can run, reuse and build on</p>
      <Link href="/studies">Browse the studies ↗</Link></header><StudyTimeline atlas={atlas} /></div>
    <section className={styles.workspace}><div className={styles.sectionHead}><h2>From paper to protocol</h2><Link href="/download">Explore HumanStudy Desktop ↗</Link></div><DesktopPreview /></section>
    <LibraryPreview atlas={atlas} />
    <section className={styles.community}><h2>Used by researchers at</h2><PartnerUniversities label="Institutions of researchers who use HumanStudy-Hub" /></section></div>;
}
