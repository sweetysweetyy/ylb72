export type QrItem = { id: string; url: string; created_at: string; slug: string; dynamic: boolean };
export type QrScan = { id: string; qr_id: string; scanned_at: string; device: string; os: string; browser: string; country: string | null };
type CodeRow = QrItem & { user_id: string };
type ScanRow = QrScan & { user_id: string };
export type Database = { public: {
 Tables: {
  sqr_codes: { Row: CodeRow; Insert: { url: string; user_id?: string; dynamic?: boolean }; Update: { url?: string; dynamic?: boolean }; Relationships: [] };
  sqr_scans: { Row: ScanRow; Insert: Omit<ScanRow, 'id' | 'scanned_at'>; Update: never; Relationships: [] };
 };
 Views: { [_ in never]: never }; Enums: { [_ in never]: never }; CompositeTypes: { [_ in never]: never };
 Functions: { sqr_record_scan: { Args: { _slug: string; _device: string; _os: string; _browser: string; _country: string | null }; Returns: string | null } };
} };
