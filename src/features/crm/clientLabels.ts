export const CLIENT_KIND_OPTIONS = [
  { value: "legal_entity", label: "Юрлицо" },
  { value: "individual_entrepreneur", label: "ИП" },
  { value: "individual", label: "Физлицо" },
] as const;

export function getClientKindLabel(kind: string): string {
  if (kind === "legal_entity" || kind === "org") return "Юрлицо";
  if (kind === "individual_entrepreneur" || kind === "ip") return "ИП";
  if (kind === "individual") return "Физлицо";
  return kind;
}

export function matchesClientKind(kind: string, filter: string): boolean {
  if (!filter || filter === "all") return true;
  if (filter === "legal_entity") return kind === "legal_entity" || kind === "org";
  if (filter === "individual_entrepreneur") return kind === "individual_entrepreneur" || kind === "ip";
  return kind === filter;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}
