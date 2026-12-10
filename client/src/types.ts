export type ItemType = 'TOOLS' | 'MATERIAL';

export type RequestMode = 'SELF_PICKUP' | 'REQUEST';

export type RequestStatus =
  | 'DICETAK'
  | 'MENUNGGU'
  | 'DISIAPKAN'
  | 'SIAP_DIAMBIL'
  | 'SELESAI'
  | 'DIBATALKAN';

export type ReturnStatus =
  | 'NONE'
  | 'DIPINJAM'
  | 'MENUNGGU_VERIFIKASI'
  | 'DIKEMBALIKAN'
  | 'RUSAK'
  | 'HILANG';

export type ReturnCondition = 'BAIK' | 'RUSAK' | 'HILANG';

export type PrintFormat = 'THERMAL_80' | 'A4';

export type RouteKey = 'kiosk' | 'standby' | 'admin';

export interface CatalogItem {
  id: number;
  code: string;
  name: string;
  type: ItemType;
  category: string;
  rack_location: string;
  unit: string;
  stock: number;
  min_stock: number;
  description: string;
  image_url?: string;
  active: number;
  created_at: string;
  updated_at: string;
}

export interface RequestLineItem {
  id: number;
  request_id: number;
  item_id: number | null;
  item_code: string;
  item_name: string;
  item_type: ItemType;
  rack_location: string;
  unit: string;
  qty: number;
  checked: number;
  returned_qty?: number;
  return_status?: ReturnStatus;
  return_condition?: string;
  return_notes?: string;
  returned_at?: string;
}

export interface WorkshopRequest {
  id: number;
  request_code: string;
  mode: RequestMode;
  requester_name: string;
  department: string;
  work_order: string;
  notes: string;
  status: RequestStatus;
  print_format: PrintFormat;
  return_due_at?: string;
  created_at: string;
  updated_at: string;
  items: RequestLineItem[];
}

export interface ToolLoan extends RequestLineItem {
  request_code: string;
  mode: RequestMode;
  requester_name: string;
  department: string;
  work_order: string;
  request_status: RequestStatus;
  return_due_at: string;
  borrowed_at: string;
  remaining_qty: number;
  is_overdue: boolean;
}

export interface WorkshopStats {
  menunggu: number;
  disiapkan: number;
  siap_diambil: number;
  selesai_hari_ini: number;
  ambil_sendiri_hari_ini: number;
  pending_total: number;
  tools_dipinjam?: number;
  tools_menunggu_verifikasi?: number;
  tools_overdue?: number;
}

export interface ServerInfo {
  port: number;
  lan_addresses: Array<{ interface: string; address: string }>;
  urls: {
    kiosk: string;
    standby: string;
    admin: string;
  };
  connected_clients: number;
  stats: WorkshopStats;
}

export interface KioskUser {
  id: number;
  nip: string;
  name: string;
  department: string;
  role: 'USER' | 'ADMIN';
  active: number;
  created_at?: string;
  updated_at?: string;
}

export interface ReportSummary {
  total_transactions: number;
  request_count: number;
  self_pickup_count: number;
  completed_count: number;
  cancelled_count: number;
  total_items_lines: number;
  total_qty: number;
  tools_qty: number;
  material_qty: number;
  loans_total: number;
  loans_returned: number;
  loans_active: number;
  loans_overdue: number;
  loans_damaged_or_lost: number;
}

export interface ReportDepartmentRow {
  department: string;
  transactions: number;
  total_qty: number;
  tools_qty: number;
  material_qty: number;
}

export interface ReportTopItemRow {
  item_code: string;
  item_name: string;
  item_type: ItemType;
  rack_location: string;
  unit: string;
  frequency: number;
  total_qty: number;
}

export interface ReportData {
  summary: ReportSummary;
  by_department: ReportDepartmentRow[];
  top_items: ReportTopItemRow[];
  transactions: WorkshopRequest[];
  loans: ToolLoan[];
}

export interface ToastItem {
  id: number;
  message: string;
  type: 'info' | 'success' | 'error';
}
