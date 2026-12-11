import { createElement } from "react";
import Script from "next/script";
import records from "@/data/exhibit-timeline.json";

import type { DisciplineAtlas } from "@/lib/discipline-atlas";

const featured = new Set(records.map(record => record.paperId));
const fieldArt: Record<string, string> = {
  "12": "writing", "14": "auction", "17": "games", "18": "risk", "20": "prices",
  "23": "opportunity", "26": "anchoring", "27": "consensus", "28": "representativeness",
  "32": "framing", "33": "groups", "36": "headlines",
};

export default function StudyTimeline({atlas}: {atlas: DisciplineAtlas}) {
  const catalog = atlas.fields.flatMap(field => field.branches.flatMap(branch =>
    branch.papers.filter(p => !featured.has(p.id)).map(p => ({
      id: p.id, title: p.title, year: p.year, field: field.label, subject: branch.label,
      art: fieldArt[field.id] ?? "trust",
    }))
  ));
  return <>
    <Script src="/exhibit/ribbon.js" strategy="afterInteractive" />
    {createElement("hs-exhibit", { className: "exhibition", "data-catalog": JSON.stringify(catalog), role: "region", tabIndex: 0, "aria-keyshortcuts": "ArrowLeft ArrowRight", "aria-description": "Use the left and right arrow keys to explore studies.", "aria-label": "Explore the study collection" },
      <div className="orbit-art">
        <canvas aria-hidden="true" />
        <span className="study-year" aria-hidden="true">{records[0].year}</span>
      </div>,
      records.map((record, index) => <article key={record.key} className="study-slide" data-year={record.year} data-paper={record.paperId} hidden={index !== 0}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="specimen" src={`/exhibit/starfields/${record.key}.webp`} width="1050" height="700" alt={record.specimen} />
        <div className="caption"><small>{record.year} · {record.authors}</small>
          <h2>{record.title}</h2><p>{record.question}</p>

        </div>
      </article>)

    )}
  </>;
}
