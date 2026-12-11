"use client";

import Link from "next/link";
import { useState } from "react";
import type { DisciplineAtlas } from "@/lib/discipline-atlas";
import styles from "./discipline-map.module.css";

type Props = {
  atlas: DisciplineAtlas;
  focusPaper?: string;
  onPreview?: (id: string) => void;
  visibleIds?: string[];
};
const colors = ["#6ebbb0","#71a9c1","#9cc5c3","#659eae","#8baac3","#609c91","#8ab5b6"];
const pageSize = 6;
function point(angle: number, radius: number) {
  return [(160 + Math.sin(angle) * radius).toFixed(3), (160 - Math.cos(angle) * radius).toFixed(3)].join(" ");
}
function sector(start: number, end: number, inner: number, outer: number) {
  const stop = Math.min(end, start+2*Math.PI-.00001);
  const major = Number(stop-start > Math.PI);
  return `M${point(start,outer)}A${outer} ${outer} 0 ${major} 1 ${point(stop,outer)}L${point(stop,inner)}A${inner} ${inner} 0 ${major} 0 ${point(start,inner)}Z`;
}

export default function DisciplineMap({ atlas, focusPaper, visibleIds, onPreview }: Props) {
  const initialField = focusPaper && atlas.fields.find(f => f.branches.some(b => b.papers.some(p => p.id === focusPaper)));
  const initialBranch = initialField && initialField.branches.find(b => b.papers.some(p => p.id === focusPaper));
  const [fieldId, chooseField] = useState(initialField ? initialField.id : "");
  const [branchId, chooseBranch] = useState(initialBranch ? initialBranch.id : "");
  const [page, setPage] = useState(initialBranch ? Math.floor(initialBranch.papers.findIndex(p=>p.id===focusPaper)/pageSize) : 0);
  const field = atlas.fields.find(f=>f.id===fieldId), branch = field?.branches.find(b=>b.id===branchId);
  const count = branch?.papers.length ?? field?.count ?? atlas.total;
  const go = (f="", b="") => { chooseField(f); chooseBranch(b); setPage(0); };
  const groups = field ? [field] : atlas.fields;
  const total = field?.count ?? atlas.total;
  let offset = 0;
  const arcs = [];
  for (const group of groups) {
    const start = offset;
    const baseColor = group.id==="pending" ? "#77828d" : colors[atlas.fields.indexOf(group)%colors.length];
    offset += group.count;
    let childOffset = start;
    const angle = (n: number) => 2*Math.PI*n/Math.max(total,1);
    const children = [];
    for (const [i, child] of group.branches.entries()) {
      const a = angle(childOffset);
      childOffset += child.papers.length;
      children.push(<path key={child.id} d={sector(a,angle(childOffset),107,137)}
        fill={baseColor} opacity={branch && child.id!==branch.id ? .22 : .49+.12*(i%4)}
        onClick={()=>go(group.id,child.id)}><title>{`${child.label} · ${child.papers.length} papers`}</title></path>);
    }
    arcs.push(<g key={group.id}><path d={sector(angle(start),angle(offset),82,104)} fill={baseColor}
      onClick={()=>go(group.id)}><title>{`${group.label} · ${group.count} papers`}</title></path>{children}</g>);
  }
  return <section className={styles.map} aria-label="Map of papers by discipline">
    <header className={styles.heading}><h2 tabIndex={-1}>Discipline map</h2><span>Full library</span></header>
    <div className={styles.breadcrumb}><button type="button" onClick={()=>go()} disabled={!field}>All disciplines</button>
      {field && <><span> / </span><button type="button" disabled={!branch} onClick={()=>go(field.id)}>{field.label}</button></>}
      {branch && <><span> / </span>{branch.label}</>}</div>
    <div className={styles.layout}>
      <svg className={styles.chart} viewBox="0 0 320 320" role="img" aria-label="Paper counts by discipline in the inner ring and subdiscipline in the outer ring">
        {Array.from({length:96},(_,i)=><path key={i} d={`M${point(i*Math.PI/48,144)}L${point(i*Math.PI/48,i%8?146:151)}`} stroke="#56717d" />)}
        <g stroke="#112932" strokeWidth="1.1" className={styles.sectors}>{arcs}</g>
        <text x="160" y="164" className={styles.number}>{count}</text><text x="160" y="184" className={styles.unit}>papers</text>
      </svg>
      <div className={styles.directory} key={branchId || fieldId || "all"}>
        <p className={styles.directoryTitle}>{branch ? "Papers" : field ? "Subdisciplines" : "Disciplines"}</p>
        {!field && atlas.fields.map((f,i)=><button key={f.id} onClick={()=>go(f.id)}><i style={{background:f.id==="pending"?"#77828d":colors[i%colors.length]}}/><span>{f.label}</span><b>{f.count}</b></button>)}
        {field && !branch && field.branches.map(b=><button key={b.id} onClick={()=>go(field.id,b.id)}><span>{b.label}</span><b>{b.papers.length}</b></button>)}
        {branch && branch.papers.slice(page*pageSize,(page+1)*pageSize).map(p=><div className={styles.paper} key={p.id}>
          <Link href={`/studies/${p.id}`}>{p.title} ↗</Link>
          {p.year && <small>{p.year}</small>}
          {onPreview && visibleIds?.includes(p.id) && <button onClick={()=>onPreview(p.id)}>Preview in list</button>}
        </div>)}
        {branch && branch.papers.length>pageSize && <div className={styles.pages}><button aria-label="Previous papers" disabled={!page} onClick={()=>setPage(page-1)}>←</button>
          <span>{page+1} / {Math.ceil(branch.papers.length/pageSize)}</span><button aria-label="Next papers" disabled={(page+1)*pageSize>=count} onClick={()=>setPage(page+1)}>→</button></div>}
      </div>
    </div>
    <footer className={styles.source}><a href="https://help.openalex.org/data/subfields/">OpenAlex field &amp; subfield ↗</a><span>OpenAlex matches and editorial subject assignments · One count per record</span></footer>
  </section>;
}
