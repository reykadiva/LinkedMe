export const LINK_CATEGORIES = [
  "Project",
  "Hosting",
  "Database",
  "Panel",
  "Docs",
  "Lainnya",
] as const;

export type LinkCategory = (typeof LINK_CATEGORIES)[number];

export type PingState = "online" | "slow" | "down" | "unchecked";

export interface LinkStatusCheck {
  state: PingState;
  statusCode: number | null;
  latencyMs: number | null;
  checkedAt: string;
  error?: string;
}

export interface LinkItem {
  id: string;
  title: string;
  url: string;
  slug: string;
  category: LinkCategory;
  tags: string[];
  note: string;
  pinned: boolean;
  clicks: number;
  lastAccessedAt: string | null;
  lastCheck: LinkStatusCheck | null;
  createdAt: string;
  updatedAt: string;
}

export interface ValidatedLinkInput {
  title: string;
  url: string;
  slug: string;
  category: LinkCategory;
  tags: string[];
  note: string;
  pinned: boolean;
}

export type SortField =
  | "updatedAt"
  | "createdAt"
  | "clicks"
  | "title"
  | "lastAccessedAt";

export type SortOrder = "asc" | "desc";

export interface ExportBundle {
  app: "LinkedMe";
  version: 1;
  exportedAt: string;
  count: number;
  links: LinkItem[];
}
