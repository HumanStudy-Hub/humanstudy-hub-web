import Link from "next/link";
import DisciplineMap from "@/app/studies/DisciplineMap";
import type { DisciplineAtlas } from "@/lib/discipline-atlas";

export default function LibraryPreview({ atlas }: { atlas: DisciplineAtlas }) {
  const fields = atlas.fields.filter(field => field.id !== "pending");
  const subfields = fields.reduce((sum, field) => sum + field.branches.length, 0);
  return <section id="library" className="home-library" aria-label="Study Library">
    <div><h2>Study Library</h2>
      <p>Explore {atlas.total} papers in the collection. Follow a discipline into its subdisciplines to discover the studies behind each segment.</p>
      <p>{fields.length} disciplines · {subfields} subdisciplines</p>
      <Link className="library-link" href="/studies">Browse the full library ↗</Link>
    </div><DisciplineMap atlas={atlas} />
  </section>;
}
