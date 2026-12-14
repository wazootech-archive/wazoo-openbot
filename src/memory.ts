/** VOCAB is the vocabulary the remember tool writes with. */
export const VOCAB = "https://wazoo.dev/vocab#";

/** MEMORY_KINDS are the memory kinds the remember tool accepts. */
export const MEMORY_KINDS = [
  "decision",
  "preference",
  "person",
  "project",
  "finding",
  "correction",
] as const;

/** MemoryKind is one of MEMORY_KINDS. */
export type MemoryKind = (typeof MEMORY_KINDS)[number];

/** isMemoryKind reports whether a string is one of MEMORY_KINDS. */
export function isMemoryKind(kind: string): kind is MemoryKind {
  return (MEMORY_KINDS as readonly string[]).includes(kind);
}

/** escapeTurtle escapes a literal for Turtle output. */
export function escapeTurtle(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "")
    .replace(/\t/g, " ");
}

/**
 * memoryTurtle renders one typed memory as a Turtle document. Corrections
 * carry what they supersede so readers can trace the retraction.
 */
export function memoryTurtle(
  kind: MemoryKind,
  statement: string,
  supersedes?: string,
): string {
  const lines = [
    `@prefix wz: <${VOCAB}> .`,
    `@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .`,
    `[] a wz:${kind} ;`,
    `  wz:statement "${escapeTurtle(statement)}" ;`,
    `  wz:recordedAt "${new Date().toISOString()}"^^xsd:dateTime .`,
  ];
  if (supersedes) {
    lines.splice(
      3,
      0,
      `  wz:supersedesStatement "${escapeTurtle(supersedes)}" ;`,
    );
  }
  return lines.join("\n") + "\n";
}
