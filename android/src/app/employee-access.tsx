import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react-native';

import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentInput } from '../components/ui/fluent-input';
import { FluentText as Text } from '../components/ui/fluent-text';
import { useAuth } from '../hooks/useAuth';
import { useAppAccent } from '../hooks/useAppAccent';
import { useThemePreference } from '../hooks/useThemePreference';
import { useToast } from '../hooks/useToast';
import { api, normalizeList, type ApiError } from '../lib/api';
import { COLORS } from '../lib/config';
import type { AccessPreview, AccountScope, EmployeeAccountAccess, RoleAssignment } from '../lib/employee-account-access';

type EmployeeRow = Record<string, unknown>;
type RoleDraft = { selected: boolean; scope: AccountScope | null; ids: string; from: string; to: string; reason: string };
const scopes: Array<{ key: AccountScope | null; label: string }> = [
  { key: null, label: 'Role default' },
  { key: 'self', label: 'Self' },
  { key: 'direct_reports', label: 'Direct reports' },
  { key: 'team', label: 'Team' },
  { key: 'department', label: 'Department' },
  { key: 'branch', label: 'Branch' },
  { key: 'company', label: 'Company' },
];

const asRecord = (value: unknown): EmployeeRow => value && typeof value === 'object' && !Array.isArray(value) ? value as EmployeeRow : {};
const read = (row: EmployeeRow, ...keys: string[]) => {
  for (const key of keys) if (row[key] !== undefined && row[key] !== null && row[key] !== '') return String(row[key]);
  return '';
};
const human = (value: string) => value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateLabel = (value: string | null) => value ? new Date(value).toLocaleString() : 'Never';
const dateValid = (value: string) => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && date.getFullYear() === Number(value.slice(0, 4))
    && date.getMonth() + 1 === Number(value.slice(5, 7)) && date.getDate() === Number(value.slice(8, 10));
};

function draftsFor(account: EmployeeAccountAccess): Record<number, RoleDraft> {
  const saved = new Map(account.roles.map((role) => [role.role_id, role]));
  return Object.fromEntries(account.role_catalog.map((role) => {
    const assignment = saved.get(role.id);
    return [role.id, {
      selected: Boolean(assignment),
      scope: assignment?.scope_type ?? null,
      ids: assignment?.scope_ids?.join(', ') ?? '',
      from: assignment?.valid_from ?? '',
      to: assignment?.valid_to ?? '',
      reason: assignment?.reason ?? '',
    } satisfies RoleDraft];
  }));
}

function roleChanges(account: EmployeeAccountAccess, drafts: Record<number, RoleDraft>) {
  const saved = new Map(account.roles.map((role) => [role.role_id, role]));
  const assignments: RoleAssignment[] = [];
  const remove_role_ids: number[] = [];
  for (const role of account.role_catalog) {
    const draft = drafts[role.id];
    const previous = saved.get(role.id);
    if (!draft?.selected) {
      if (previous) remove_role_ids.push(role.id);
      continue;
    }
    const ids = draft.ids.trim() ? draft.ids.split(',').map((part) => Number(part.trim())) : null;
    const next: RoleAssignment = {
      role_id: role.id,
      scope_type: draft.scope,
      scope_ids: draft.scope === 'branch' || draft.scope === 'department' ? ids : null,
      valid_from: draft.from || null,
      valid_to: draft.to || null,
      reason: draft.reason.trim() || null,
    };
    const same = previous && previous.scope_type === next.scope_type
      && JSON.stringify(previous.scope_ids ?? null) === JSON.stringify(next.scope_ids)
      && (previous.valid_from ?? null) === next.valid_from
      && (previous.valid_to ?? null) === next.valid_to
      && (previous.reason ?? null) === next.reason;
    if (!same) assignments.push(next);
  }
  return { assignments, remove_role_ids };
}

export default function EmployeeAccessScreen() {
  const router = useRouter();
  const auth = useAuth();
  const accent = useAppAccent();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const canRead = ['employees:read', 'company_users:read'].every((key) => auth.user?.permissions?.includes(key));

  const [searchDraft, setSearchDraft] = React.useState('');
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [employee, setEmployee] = React.useState<{ id: number; name: string } | null>(null);
  const [drafts, setDrafts] = React.useState<Record<number, RoleDraft>>({});
  const [editRoleId, setEditRoleId] = React.useState<number | null>(null);
  const [roleReason, setRoleReason] = React.useState('');
  const [preview, setPreview] = React.useState<AccessPreview | null>(null);
  const [permissionSearch, setPermissionSearch] = React.useState('');
  const [blockAction, setBlockAction] = React.useState<{ key: string; permissionId: number; blocked: boolean; alsoBlocks: string[] } | null>(null);
  const [blockReason, setBlockReason] = React.useState('');
  const [blockExpiry, setBlockExpiry] = React.useState('');
  const [historyPage, setHistoryPage] = React.useState(1);
  const [busy, setBusy] = React.useState(false);

  const employeesQuery = useQuery({ queryKey: ['mobileEmployeeAccessEmployees', search, page], queryFn: () => api.listEmployeesForAccountAccess(search, page), enabled: canRead && employee === null });
  const accountQuery = useQuery({ queryKey: ['mobileEmployeeAccountAccess', employee?.id], queryFn: () => api.getEmployeeAccountAccess(employee!.id), enabled: canRead && employee !== null });
  const account = accountQuery.data?.account ?? null;
  const canEditAccount = account?.can_edit === true && auth.user?.permissions?.includes('company_users:update') === true;
  const historyQuery = useQuery({ queryKey: ['mobileEmployeeAccessHistory', employee?.id, historyPage], queryFn: () => api.getEmployeeAccessHistory(employee!.id, historyPage), enabled: canRead && employee !== null && account?.can_view_history === true });
  const [employeeRows, setEmployeeRows] = React.useState<EmployeeRow[]>([]);
  React.useEffect(() => { let active = true; void normalizeList(employeesQuery.data).then((rows) => { if (active) setEmployeeRows(rows); }); return () => { active = false; }; }, [employeesQuery.data]);
  React.useEffect(() => { if (account) { setDrafts(draftsFor(account)); setPreview(null); setRoleReason(''); setEditRoleId(null); } }, [account]);
  const pagination = asRecord(asRecord(employeesQuery.data).meta);
  const visibleDrafts = account && !Object.keys(drafts).length ? draftsFor(account) : drafts;
  const changes = account ? roleChanges(account, visibleDrafts) : { assignments: [], remove_role_ids: [] };
  const hasChanges = changes.assignments.length > 0 || changes.remove_role_ids.length > 0;
  const visiblePermissions = (account?.effective_permissions ?? []).filter(({ key }) => key.toLowerCase().includes(permissionSearch.trim().toLowerCase()));
  const blockOptions = new Map((account?.block_options ?? []).map((option) => [option.key, option]));
  const card = [styles.card, { backgroundColor: surface, borderColor: border }];
  const body = (value: string) => <Text style={[styles.body, { color: foreground }]}>{value}</Text>;
  const hint = (value: string) => <Text style={[styles.hint, { color: muted }]}>{value}</Text>;
  const sectionTitle = (value: string) => <Text style={[styles.sectionTitle, { color: foreground }]}>{value}</Text>;
  const showError = (error: Error | null) => error ? <Text accessibilityRole="alert" style={[styles.hint, { color: COLORS.error }]}>{error.message}</Text> : null;

  const editDraft = (id: number, update: Partial<RoleDraft>) => {
    setDrafts((current) => {
      const base = !Object.keys(current).length && account ? draftsFor(account) : current;
      return { ...base, [id]: { ...base[id], ...update } };
    });
    setPreview(null);
  };

  const validateChanges = () => {
    for (const [id, draft] of Object.entries(visibleDrafts)) {
      if (!draft.selected) continue;
      if (!dateValid(draft.from) || !dateValid(draft.to) || draft.from && draft.to && draft.from > draft.to) {
        toast.error(`Check the dates for role #${id}. Use YYYY-MM-DD and put the start before the end.`);
        return false;
      }
      if ((draft.scope === 'branch' || draft.scope === 'department') && draft.ids.trim() && !/^\d+(\s*,\s*\d+)*$/.test(draft.ids.trim())) {
        toast.error(`Enter numeric scope IDs separated by commas for role #${id}.`);
        return false;
      }
      if (draft.reason.length > 500) { toast.error(`Keep the note for role #${id} within 500 characters.`); return false; }
    }
    return true;
  };

  const submitRoles = async (isPreview: boolean) => {
    if (!employee || !account || busy || !hasChanges || !validateChanges()) return;
    if (!isPreview && !roleReason.trim()) return toast.error('Enter a reason for the role changes.');
    if (!isPreview && roleReason.length > 500) return toast.error('Keep the reason within 500 characters.');
    setBusy(true);
    try {
      const result = await api.editEmployeeAccountRoles(employee.id, account, changes, isPreview, isPreview ? undefined : roleReason.trim());
      if (isPreview) setPreview(result);
      else {
        setPreview(null);
        await queryClient.invalidateQueries({ queryKey: ['mobileEmployeeAccountAccess', employee.id] });
        await queryClient.invalidateQueries({ queryKey: ['mobileEmployeeAccessHistory', employee.id] });
        toast.success('Role changes saved.');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update roles.');
      if (!isPreview) setPreview(null);
      if ((error as ApiError)?.status === 409) await accountQuery.refetch();
    } finally { setBusy(false); }
  };

  const submitBlock = async () => {
    if (!employee || !account || !blockAction || busy) return;
    if (!blockReason.trim()) return toast.error('Enter a reason.');
    if (blockReason.length > 500) return toast.error('Keep the reason within 500 characters.');
    let expires_at: string | undefined;
    if (blockAction.blocked && blockExpiry.trim()) {
      if (!dateValid(blockExpiry)) return toast.error('Use YYYY-MM-DD for the expiry date.');
      const expiry = new Date(`${blockExpiry}T23:59:59`);
      if (expiry <= new Date()) return toast.error('Choose a future expiry date.');
      expires_at = expiry.toISOString();
    }
    setBusy(true);
    try {
      await api.editEmployeePermissionBlock(employee.id, account, blockAction.permissionId, { blocked: blockAction.blocked, reason: blockReason.trim(), ...(expires_at ? { expires_at } : {}) });
      setBlockAction(null);
      setBlockReason('');
      setBlockExpiry('');
      await queryClient.invalidateQueries({ queryKey: ['mobileEmployeeAccountAccess', employee.id] });
      await queryClient.invalidateQueries({ queryKey: ['mobileEmployeeAccessHistory', employee.id] });
      toast.success(blockAction.blocked ? 'Permission blocked.' : 'Permission unblocked.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not change the permission block.');
      if ((error as ApiError)?.status === 409) { setBlockAction(null); await accountQuery.refetch(); }
    } finally { setBusy(false); }
  };

  const backToEmployees = () => { setEmployee(null); setDrafts({}); setHistoryPage(1); setPermissionSearch(''); setPreview(null); };

  return <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: background }}>
    <MobileTopBar auth={auth} title="Employee access" showBackButton onBackPress={() => employee ? backToEmployees() : router.back()} />
    <ScrollView refreshControl={<RefreshControl refreshing={employee ? accountQuery.isRefetching : employeesQuery.isRefetching} onRefresh={() => void (employee ? accountQuery.refetch() : employeesQuery.refetch())} tintColor={accent} />} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {!canRead ? <View style={card}>{body('You do not have permission to view employee account access.')}</View> : employee ? <>
        <FluentButton appearance="subtle" onPress={backToEmployees}>Back to employees</FluentButton>
        <View style={card}>{sectionTitle(employee.name)}{account ? hint(`${account.email} · ${human(account.status)} membership`) : null}</View>
        {accountQuery.isLoading ? hint('Loading account access…') : null}
        {showError(accountQuery.error)}
        {!accountQuery.isLoading && !accountQuery.isError && !account ? <View style={card}>{body('No login account is linked to this employee.')}</View> : null}
        {account ? <>
          <View style={card}>
            {sectionTitle('Account')}
            {hint(`Login: ${human(account.user_status)} · Last sign-in: ${dateLabel(account.last_login_at)}`)}
            {!canEditAccount ? hint('View-only access') : null}
          </View>
          <View style={card}>
            {sectionTitle('Company roles')}
            {account.role_catalog.length === 0 ? hint('No roles available.') : null}
            {account.role_catalog.map((role) => {
              const draft = visibleDrafts[role.id];
              const selected = draft?.selected === true;
              return <View key={role.id} style={[styles.listRow, { borderBottomColor: border }]}>
                <View style={styles.rowCopy}>{body(role.display_name || role.name)}{hint(selected ? `${human(draft.scope || role.default_scope_type || 'role default')} reach${draft.from || draft.to ? ` · ${draft.from || 'Any date'} to ${draft.to || 'Any date'}` : ''}` : 'Not assigned')}</View>
                {canEditAccount ? <FluentButton size="small" appearance="secondary" onPress={() => editDraft(role.id, { selected: !selected })}>{selected ? 'Remove' : 'Add'}</FluentButton> : null}
                {canEditAccount && selected ? <FluentButton size="small" appearance="subtle" onPress={() => setEditRoleId(editRoleId === role.id ? null : role.id)}>Reach</FluentButton> : null}
                {canEditAccount && selected && editRoleId === role.id ? <View style={styles.editor}>
                  {hint('Data reach')}
                  <View style={styles.chips}>{scopes.map((scope) => <Pressable key={scope.label} onPress={() => editDraft(role.id, { scope: scope.key, ids: scope.key === 'branch' || scope.key === 'department' ? draft.ids : '' })} style={[styles.chip, { borderColor: draft.scope === scope.key ? accent : border, backgroundColor: draft.scope === scope.key ? `${accent}22` : surface }]}><Text style={{ color: foreground }}>{scope.label}</Text></Pressable>)}</View>
                  {draft.scope === 'branch' || draft.scope === 'department' ? <FluentInput label={`${human(draft.scope)} IDs (optional, comma separated)`} value={draft.ids} onChangeText={(ids) => editDraft(role.id, { ids })} keyboardType="numbers-and-punctuation" /> : null}
                  <FluentInput label="Valid from (optional, YYYY-MM-DD)" value={draft.from} onChangeText={(from) => editDraft(role.id, { from })} />
                  <FluentInput label="Valid to (optional, YYYY-MM-DD)" value={draft.to} onChangeText={(to) => editDraft(role.id, { to })} />
                  <FluentInput label="Assignment note (optional)" value={draft.reason} onChangeText={(reason) => editDraft(role.id, { reason })} multiline />
                </View> : null}
              </View>;
            })}
            {canEditAccount && hasChanges ? <>
              <FluentButton appearance="secondary" loading={busy} disabled={busy} onPress={() => void submitRoles(true)}>Preview role changes</FluentButton>
              {preview ? <View style={[styles.preview, { borderColor: border }]}>
                {body('Role change preview')}
                {hint(`Gained: ${preview.gained.length ? preview.gained.join(', ') : 'None'}`)}
                {hint(`Lost: ${preview.lost.length ? preview.lost.join(', ') : 'None'}`)}
                {preview.conflicts.map((conflict, index) => <Text key={index} style={{ color: conflict.severity === 'blocking' ? COLORS.error : muted }}>{conflict.message}</Text>)}
                <FluentInput label="Reason for changes" value={roleReason} onChangeText={setRoleReason} multiline />
                <FluentButton loading={busy} disabled={busy || !roleReason.trim() || preview.conflicts.some((conflict) => conflict.severity === 'blocking')} onPress={() => void submitRoles(false)}>Save role changes</FluentButton>
              </View> : null}
            </> : null}
          </View>
          <View style={card}>
            {sectionTitle('Effective permissions')}
            <FluentInput label="Find permission" value={permissionSearch} onChangeText={setPermissionSearch} />
            {visiblePermissions.length === 0 ? hint('No matching active permissions.') : null}
            {visiblePermissions.slice(0, 50).map((permission) => {
              const option = blockOptions.get(permission.key);
              const activeBlock = account.blocks.some((block) => block.key === permission.key && block.active);
              return <View key={permission.key} style={[styles.listRow, { borderBottomColor: border }]}>
                <View style={styles.rowCopy}>{body(permission.key)}{hint(permission.sources.map((source) => source.role_display_name || 'Direct grant').join(', '))}</View>
                {canEditAccount && option && !activeBlock ? <FluentButton size="small" appearance="secondary" onPress={() => { setBlockAction({ key: option.key, permissionId: option.permission_id, blocked: true, alsoBlocks: option.also_blocks }); setBlockReason(''); setBlockExpiry(''); }}>Block</FluentButton> : null}
              </View>;
            })}
            {visiblePermissions.length > 50 ? hint('Showing 50 permissions. Search to find more.') : null}
            {account.direct_permissions.length ? hint(`Direct grants: ${account.direct_permissions.map((item) => item.permission).join(', ')}`) : null}
          </View>
          {account.blocks.length ? <View style={card}>
            {sectionTitle('Permission blocks')}
            {account.blocks.map((block) => {
              const option = blockOptions.get(block.key);
              return <View key={block.permission_id} style={[styles.listRow, { borderBottomColor: border }]}>
                <View style={styles.rowCopy}>{body(`${block.key} · ${block.active ? 'Blocked' : 'Expired'}`)}{hint(block.reason)}{hint(`By ${block.denied_by_name || 'Unknown'} · ${block.expires_at ? `Expires ${dateLabel(block.expires_at)}` : 'No expiry'}`)}</View>
                {canEditAccount && option ? <FluentButton size="small" appearance="secondary" onPress={() => { setBlockAction({ key: block.key, permissionId: block.permission_id, blocked: !block.active, alsoBlocks: option.also_blocks }); setBlockReason(''); setBlockExpiry(''); }}>{block.active ? 'Unblock' : 'Renew'}</FluentButton> : null}
              </View>;
            })}
          </View> : null}
          {account.can_view_history ? <View style={card}>
            {sectionTitle('Access history')}
            {historyQuery.isLoading ? hint('Loading access history…') : null}
            {showError(historyQuery.error)}
            {!historyQuery.isLoading && !historyQuery.isError && !historyQuery.data?.data.length ? hint('No access changes recorded.') : null}
            {historyQuery.data?.data.map((entry) => <View key={entry.id} style={[styles.listRow, { borderBottomColor: border }]}>
              {body(human(entry.event_type))}
              {hint(`${dateLabel(entry.occurred_at)} · ${entry.actor_name || 'System'}`)}
              {entry.reason ? hint(entry.reason) : null}
              {entry.old_values ? hint(`Before: ${JSON.stringify(entry.old_values)}`) : null}
              {entry.new_values ? hint(`After: ${JSON.stringify(entry.new_values)}`) : null}
            </View>)}
            {historyQuery.data?.meta && (historyQuery.data.meta.hasPreviousPage || historyQuery.data.meta.hasNextPage) ? <View style={styles.actions}>
              <FluentButton size="small" appearance="secondary" disabled={!historyQuery.data.meta.hasPreviousPage} onPress={() => setHistoryPage((current) => current - 1)}>Previous</FluentButton>
              {hint(`Page ${historyQuery.data.meta.currentPage} of ${historyQuery.data.meta.totalPages}`)}
              <FluentButton size="small" appearance="secondary" disabled={!historyQuery.data.meta.hasNextPage} onPress={() => setHistoryPage((current) => current + 1)}>Next</FluentButton>
            </View> : null}
          </View> : null}
        </> : null}
      </> : <>
        {sectionTitle('Employee account access')}
        {hint('Find an employee to review their login, roles, permissions, and access history.')}
        <View style={styles.searchRow}><View style={styles.searchInput}><FluentInput label="Search employees" value={searchDraft} onChangeText={setSearchDraft} onSubmitEditing={() => { setSearch(searchDraft.trim()); setPage(1); }} /></View><FluentButton size="small" onPress={() => { setSearch(searchDraft.trim()); setPage(1); }}>Search</FluentButton></View>
        {employeesQuery.isLoading ? hint('Loading employees…') : null}
        {showError(employeesQuery.error)}
        {!employeesQuery.isLoading && !employeesQuery.isError && !employeeRows.length ? <View style={card}>{body('No employees found.')}</View> : null}
        {employeeRows.map((row) => {
          const id = Number(row.id);
          const name = read(row, 'fullName', 'full_name') || [read(row, 'firstName', 'first_name'), read(row, 'lastName', 'last_name')].filter(Boolean).join(' ') || `Employee #${id}`;
          return <Pressable key={id} style={card} onPress={() => { if (Number.isInteger(id) && id > 0) { setDrafts({}); setEmployee({ id, name }); setHistoryPage(1); } }}>
            <View style={styles.employeeRow}><View style={styles.rowCopy}>{body(name)}{hint([read(row, 'employeeNo', 'employee_no'), read(row, 'email')].filter(Boolean).join(' · '))}</View><ChevronRight size={18} color={muted} /></View>
          </Pressable>;
        })}
        {employeeRows.length ? <View style={styles.actions}>
          <FluentButton size="small" appearance="secondary" disabled={page <= 1} onPress={() => setPage((current) => current - 1)}>Previous</FluentButton>
          {hint(`Page ${page}`)}
          <FluentButton size="small" appearance="secondary" disabled={pagination.hasNextPage === false || employeeRows.length < 20} onPress={() => setPage((current) => current + 1)}>Next</FluentButton>
        </View> : null}
      </>}
    </ScrollView>
    <Modal visible={Boolean(blockAction)} transparent animationType="slide" onRequestClose={() => { if (!busy) setBlockAction(null); }}>
      {blockAction ? <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}>
      <ScrollView style={[styles.blockSheet, { backgroundColor: surface, borderColor: border }]} contentContainerStyle={styles.blockSheetContent} keyboardShouldPersistTaps="handled">
        {sectionTitle(`${blockAction.blocked ? 'Block' : 'Unblock'} ${blockAction.key}`)}
        {blockAction.blocked && blockAction.alsoBlocks.length ? hint(`Also blocks: ${blockAction.alsoBlocks.join(', ')}`) : null}
        <FluentInput label="Reason" value={blockReason} onChangeText={setBlockReason} multiline />
        {blockAction.blocked ? <FluentInput label="Expiry (optional, YYYY-MM-DD)" value={blockExpiry} onChangeText={setBlockExpiry} /> : null}
        <View style={styles.actions}><FluentButton appearance="secondary" disabled={busy} onPress={() => setBlockAction(null)}>Cancel</FluentButton><FluentButton loading={busy} disabled={busy || !blockReason.trim()} onPress={() => void submitBlock()}>Confirm</FluentButton></View>
      </ScrollView>
    </KeyboardAvoidingView> : null}
    </Modal>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  card: { borderWidth: 1, borderRadius: 10, padding: 14, gap: 10 },
  sectionTitle: { fontSize: 19, fontWeight: '700' },
  body: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  hint: { fontSize: 12, lineHeight: 18 },
  searchRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  searchInput: { flex: 1 },
  employeeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowCopy: { flex: 1, gap: 3 },
  listRow: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 10, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 },
  editor: { width: '100%', gap: 8, paddingVertical: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  preview: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#0008', justifyContent: 'flex-end' },
  blockSheet: { borderWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '78%', flexGrow: 0 },
  blockSheetContent: { padding: 20, gap: 12 },
});
