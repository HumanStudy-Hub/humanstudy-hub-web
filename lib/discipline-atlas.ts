import editorial from "@/data/atlas-editorial.json";
import assignments from "@/data/atlas-classification.json";
import { getResearchIndex, includeDevelopment } from "./research";

type AtlasPaper = { id: string; title: string; year: number | null };
export type AtlasBranch = { id: string; label: string; papers: AtlasPaper[] };
export type AtlasField = { id: string; label: string; count: number; branches: AtlasBranch[] };
export type DisciplineAtlas = { total: number; fields: AtlasField[] };

const workAssignments: Record<string, { subfield: string }> = { ...editorial, ...assignments.records };
const subfields: Record<string, { field: string; label: string }> = assignments.subfields;
const fieldNames: Record<string, string> = assignments.fields;

// Only the assignments are frozen. Membership and counts follow the complete current library.
export function buildDisciplineAtlas(papers: AtlasPaper[]): DisciplineAtlas {
  const fields = new Map<string, AtlasField>();
  const branches = new Map<string, AtlasBranch>();
  const unique = new Map(papers.map(paper => [paper.id, paper]));
  for (const { id, title, year } of unique.values()) {
    const subId = workAssignments[id]?.subfield ?? "pending";
    const sub = subfields[subId] ?? { field: "pending", label: "Awaiting classification" };
    const field: AtlasField = fields.get(sub.field) ?? { id: sub.field, label: fieldNames[sub.field] ?? "Unassigned", count: 0, branches: [] };
    if (!fields.has(sub.field)) fields.set(sub.field, field);
    let branch = branches.get(subId);
    if (!branch) {
      branch = { id: subId, label: sub.label, papers: [] };
      branches.set(subId, branch);
      field.branches.push(branch);
    }
    branch.papers.push({ id, title, year });
    field.count++;
  }
  for (const field of fields.values()) {
    field.branches.sort((a,b) => b.papers.length-a.papers.length || a.label.localeCompare(b.label));
    for (const branch of field.branches) branch.papers.sort((a,b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  }
  return { total: unique.size, fields: [...fields.values()].sort((a,b) =>
    Number(a.id === "pending")-Number(b.id === "pending") || b.count-a.count || a.label.localeCompare(b.label)) };
}

export async function getDisciplineAtlas() {
  return buildDisciplineAtlas(includeDevelopment(await getResearchIndex()).papers);
}
