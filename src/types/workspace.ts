export type TipTapDocJson = Record<string, unknown>;

export interface DocumentRecord {
  id: string;
  title: string;
  doc_type: string;
  client_id: string | null;
  template_id: string | null;
  content_json: string;
  plain_text: string;
  claim_amount_kopecks: number | null;
  state_duty_kopecks: number | null;
  court_type: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveDocumentInput {
  id?: string | null;
  title: string;
  doc_type: string;
  client_id?: string | null;
  template_id?: string | null;
  content_json: string;
  claim_amount_kopecks?: number | null;
  state_duty_kopecks?: number | null;
  court_type?: string | null;
}

export interface DocumentVersionRecord {
  id: string;
  document_id: string;
  content_json: string;
  source: string;
  created_at: string;
}

export interface TemplateRecord {
  id: string;
  name: string;
  category: string;
  is_builtin: boolean;
  content_json: string;
  variables: string[];
  created_at: string;
  updated_at: string;
}

export interface UpsertTemplateInput {
  id?: string | null;
  name: string;
  category: string;
  content_json: string;
  variables?: string[];
}

export interface ClientRecord {
  id: string;
  kind: string;
  name: string;
  short_name: string;
  inn: string;
  ogrn: string;
  kpp: string;
  address: string;
  phone: string;
  email: string;
  contact_person: string;
  matter_summary: string;
  created_at: string;
  updated_at: string;
}

export interface UpsertClientInput {
  id?: string | null;
  kind: string;
  name: string;
  short_name?: string;
  inn?: string;
  ogrn?: string;
  kpp?: string;
  address?: string;
  phone?: string;
  email?: string;
  contact_person?: string;
  matter_summary?: string;
}

export interface ClientFileRecord {
  id: string;
  client_id: string | null;
  filename: string;
  ext: string;
  disk_path: string;
  extracted_text: string;
  size_bytes: number;
  created_at: string;
}
