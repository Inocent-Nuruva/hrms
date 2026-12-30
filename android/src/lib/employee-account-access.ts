export type AccountScope = 'self' | 'direct_reports' | 'team' | 'department' | 'branch' | 'company';

export type RoleAssignment = {
  role_id: number;
  scope_type?: AccountScope | null;
  scope_ids?: number[] | null;
  valid_from?: string | null;
  valid_to?: string | null;
  reason?: string | null;
};

export type EmployeeAccountAccess = {
  revision: string;
  membership_id: number;
  email: string;
  status: string;
  user_status: string;
  last_login_at: string | null;
  can_edit: boolean;
  can_view_history: boolean;
  roles: RoleAssignment[];
  role_catalog: Array<{ id: number; name: string; display_name: string; default_scope_type: AccountScope | null }>;
  direct_permissions: Array<{ id: number; permission: string; scope_type: AccountScope | null }>;
  effective_permissions: Array<{ key: string; sources: Array<{ via: string; role_display_name: string | null; grant: { scopes: string[] } }> }>;
  blocks: Array<{ permission_id: number; key: string; reason: string; denied_by_name: string | null; created_at: string; expires_at: string | null; active: boolean }>;
  block_options: Array<{ key: string; permission_id: number; also_blocks: string[] }>;
};

export type AccessHistoryEntry = {
  id: number;
  occurred_at: string;
  event_type: string;
  actor_name: string | null;
  reason: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
};

export type AccessPreview = {
  conflicts: Array<{ severity: string; message: string }>;
  gained: string[];
  lost: string[];
};
