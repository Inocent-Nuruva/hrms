import React from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import { format } from 'date-fns';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentInput } from '../components/ui/fluent-input';
import { FluentText as Text } from '../components/ui/fluent-text';
import { useAuth } from '../hooks/useAuth';
import { useAppAccent } from '../hooks/useAppAccent';
import { useThemePreference } from '../hooks/useThemePreference';
import { useToast } from '../hooks/useToast';
import { api } from '../lib/api';
import { COLORS } from '../lib/config';

type Row = Record<string, unknown>;
type Section = 'balances' | 'obligations' | 'workers' | 'classification' | 'imports' | 'attendance' | 'devices';
type BatchAction = 'submit' | 'approve' | 'return';
const record = (input: unknown): Row => input && typeof input === 'object' && !Array.isArray(input) ? input as Row : {};
const rows = (input: unknown): Row[] => Array.isArray(input) ? input.map(record) : [];
const value = (row: Row, ...keys: string[]) => {
  for (const key of keys) if (row[key] !== null && row[key] !== undefined && row[key] !== '') return String(row[key]);
  return '';
};
const titleCase = (input: string) => input.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
const permissions = {
  balances: ['payroll:ob-prepare', 'payroll:ob-review', 'payroll:ob-approve'],
  obligations: ['payroll:accounting', 'payroll:runs-approve', 'payroll:workflow-manage', 'payroll:payments-confirm'],
  workers: ['external_workers:read'],
  classification: ['employment_classification:reports'],
  imports: ['employee_import:preview'],
  attendance: ['attendance_summaries:read'],
  devices: ['attendance_devices:read', 'access_control_sync:execute'],
};
const workerTypes = ['CONSULTANT', 'INDEPENDENT_CONTRACTOR', 'OUTSOURCED_WORKER', 'AGENCY_WORKER', 'VOLUNTEER', 'BOARD_MEMBER'];
const moneyFields = ['basic', 'housing_allowance', 'transport_allowance', 'other_taxable_allowances', 'overtime', 'bonus', 'non_taxable_benefits', 'pension_employee', 'paye', 'heslb_deducted', 'loan_deductions', 'union_dues', 'other_deductions', 'pension_employer', 'sdl', 'wcf', 'health_insurance_employer'];

export default function HrOperationsScreen() {
  const auth = useAuth();
  const router = useRouter();
  const accent = useAppAccent();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { isDark } = useThemePreference();
  const userPermissions = auth.user?.permissions ?? [];
  const allowed = (section: Section) => section === 'devices'
    ? permissions.devices.every((permission) => userPermissions.includes(permission))
    : permissions[section].some((permission) => userPermissions.includes(permission));
  const available = (Object.keys(permissions) as Section[]).filter(allowed);
  const [section, setSection] = React.useState<Section | null>(null);
  const active = section && allowed(section) ? section : available[0];
  const [selectedBatch, setSelectedBatch] = React.useState<number | null>(null);
  const [selectedEmployee, setSelectedEmployee] = React.useState<number | null>(null);
  const [ytdDraft, setYtdDraft] = React.useState<Row>({});
  const [employeeReason, setEmployeeReason] = React.useState('');
  const [previewIssues, setPreviewIssues] = React.useState<Row[]>([]);
  const [importJob, setImportJob] = React.useState<string | null>(null);
  const [reconRow, setReconRow] = React.useState<Row | null>(null);
  const [filedAmount, setFiledAmount] = React.useState('');
  const [reconEvidence, setReconEvidence] = React.useState('');
  const [reconReason, setReconReason] = React.useState('');
  const [selectedObligation, setSelectedObligation] = React.useState<number | null>(null);
  const [obligationDecision, setObligationDecision] = React.useState<'POST' | 'REJECT' | null>(null);
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [batchAction, setBatchAction] = React.useState<BatchAction | null>(null);
  const [comment, setComment] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [creatingBatch, setCreatingBatch] = React.useState(false);
  const [configuring, setConfiguring] = React.useState(false);
  const [configPeriodId, setConfigPeriodId] = React.useState<number | null>(null);
  const [configEnabled, setConfigEnabled] = React.useState(false);
  const [configTolerance, setConfigTolerance] = React.useState('1000');
  const [configReason, setConfigReason] = React.useState('');
  const [periodId, setPeriodId] = React.useState<number | null>(null);
  const [reference, setReference] = React.useState('');
  const [workerForm, setWorkerForm] = React.useState<Row | null>(null);
  const [workerType, setWorkerType] = React.useState(workerTypes[0]);
  const [asOf, setAsOf] = React.useState('');
  const [asOfDraft, setAsOfDraft] = React.useState('');
  const [importMode, setImportMode] = React.useState('CREATE_ONLY');
  const [activationMode, setActivationMode] = React.useState('CREATE_ONBOARDING');
  const [processValidOnly, setProcessValidOnly] = React.useState(true);
  const [importReason, setImportReason] = React.useState('');
  const [employeePreview, setEmployeePreview] = React.useState<Row | null>(null);
  const [selectedImportRows, setSelectedImportRows] = React.useState<number[]>([]);
  const [previewPage, setPreviewPage] = React.useState(1);
  const [importOutcome, setImportOutcome] = React.useState<Row | null>(null);
  const [attendanceDateDraft, setAttendanceDateDraft] = React.useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [attendanceDate, setAttendanceDate] = React.useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [attendancePage, setAttendancePage] = React.useState(1);
  const [syncDeviceId, setSyncDeviceId] = React.useState<number | null>(null);
  const [syncDate, setSyncDate] = React.useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [syncJobId, setSyncJobId] = React.useState<string | null>(null);
  const [syncFeedback, setSyncFeedback] = React.useState('');
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const canPrepare = userPermissions.includes('payroll:ob-prepare');
  const canConfigure = userPermissions.includes('company_users:manage');
  const canReview = userPermissions.includes('payroll:ob-review') || userPermissions.includes('payroll:ob-approve');
  const canApprove = userPermissions.includes('payroll:ob-approve');
  const canManageWorkers = userPermissions.includes('external_workers:manage') && userPermissions.includes('external_workers:read');
  const canExecuteImport = userPermissions.includes('employee_import:execute');

  const balancesQuery = useQuery({ queryKey: ['mobileOpeningBalances'], queryFn: api.getOpeningBalanceWorkspace, enabled: active === 'balances' });
  const detailQuery = useQuery({ queryKey: ['mobileOpeningBalance', selectedBatch], queryFn: () => api.getOpeningBalanceBatch(selectedBatch!), enabled: active === 'balances' && selectedBatch !== null });
  const rosterQuery = useQuery({ queryKey: ['mobileOpeningBalanceEmployees', selectedBatch, search, page], queryFn: () => api.getOpeningBalanceEmployees(selectedBatch!, search, page), enabled: active === 'balances' && selectedBatch !== null });
  const employeeQuery = useQuery({ queryKey: ['mobileOpeningBalanceEmployee', selectedBatch, selectedEmployee], queryFn: () => api.getOpeningBalanceEmployee(selectedBatch!, selectedEmployee!), enabled: active === 'balances' && selectedBatch !== null && selectedEmployee !== null });
  const reconciliationQuery = useQuery({ queryKey: ['mobileOpeningBalanceReconciliation', selectedBatch], queryFn: () => api.getOpeningBalanceReconciliation(selectedBatch!), enabled: active === 'balances' && selectedBatch !== null });
  const importQuery = useQuery({ queryKey: ['mobileOpeningBalanceImport', importJob], queryFn: () => api.getOpeningBalanceImport(importJob!), enabled: Boolean(importJob), refetchInterval: (query) => ['READY', 'APPLIED', 'FAILED'].includes(String(query.state.data?.status)) ? false : 3000 });
  const obligationsQuery = useQuery({ queryKey: ['mobileOpeningObligations'], queryFn: api.getOpeningObligations, enabled: active === 'obligations' });
  const obligationDetailQuery = useQuery({ queryKey: ['mobileOpeningObligation', selectedObligation], queryFn: () => api.getOpeningObligationBatch(selectedObligation!), enabled: active === 'obligations' && selectedObligation !== null });
  const workersQuery = useQuery({ queryKey: ['mobileExternalWorkers'], queryFn: api.getExternalWorkers, enabled: active === 'workers' });
  const classificationQuery = useQuery({ queryKey: ['mobileClassification', asOf], queryFn: () => api.getEmploymentClassificationSummary(asOf || undefined), enabled: active === 'classification' });
  const attendanceQuery = useQuery({ queryKey: ['mobileHrDailyAttendance', attendanceDate, attendancePage], queryFn: () => api.getAttendanceDailySummaries(attendanceDate, attendancePage), enabled: active === 'attendance' });
  const statusCountsQuery = useQuery({ queryKey: ['mobileHrDailyAttendanceCounts', attendanceDate], queryFn: () => api.getAttendanceDailyStatusCounts(attendanceDate), enabled: active === 'attendance' });
  const devicesQuery = useQuery({ queryKey: ['mobileHikvisionDevices'], queryFn: api.getHikvisionDevices, enabled: active === 'devices' });
  const deviceStatusQuery = useQuery({ queryKey: ['mobileHikvisionDeviceStatus', syncDeviceId], queryFn: () => api.getHikvisionDeviceSyncStatus(syncDeviceId!), enabled: active === 'devices' && syncDeviceId !== null });
  const balances = rows(balancesQuery.data?.batches);
  const periods = rows(balancesQuery.data?.periods);
  const currentBatch = detailQuery.data ?? balances.find((batch) => Number(batch.id) === selectedBatch) ?? {};
  const workerRecords = rows(workersQuery.data?.records);
  const refreshing = [balancesQuery, detailQuery, rosterQuery, obligationsQuery, workersQuery, classificationQuery, attendanceQuery, statusCountsQuery, devicesQuery, deviceStatusQuery].some((query) => query.isRefetching);
  React.useEffect(() => {
    if (!employeeQuery.data) return;
    setYtdDraft(record(record(employeeQuery.data.input).ytd));
    setEmployeeReason('');
    setPreviewIssues([]);
  }, [employeeQuery.data]);
  const refresh = async () => {
    if (active === 'balances') await Promise.all([balancesQuery.refetch(), ...(selectedBatch ? [detailQuery.refetch(), rosterQuery.refetch(), reconciliationQuery.refetch()] : [])]);
    if (active === 'obligations') await obligationsQuery.refetch();
    if (active === 'workers') await workersQuery.refetch();
    if (active === 'classification') await classificationQuery.refetch();
    if (active === 'attendance') await Promise.all([attendanceQuery.refetch(), statusCountsQuery.refetch()]);
    if (active === 'devices') await Promise.all([devicesQuery.refetch(), ...(syncDeviceId ? [deviceStatusQuery.refetch()] : [])]);
  };
  const runBatchAction = async () => {
    if (!selectedBatch || !batchAction) return;
    if ((batchAction === 'approve' || batchAction === 'return') && !comment.trim()) return toast.error('Enter a reason before continuing.');
    setBusy(true);
    try {
      await api.transitionOpeningBalanceBatch(selectedBatch, batchAction, comment.trim());
      await queryClient.invalidateQueries({ queryKey: ['mobileOpeningBalance'] });
      setBatchAction(null);
      setComment('');
      toast.success('Opening balance batch updated.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update the batch.'); }
    finally { setBusy(false); }
  };
  const createBatch = async () => {
    const period = periods.find((item) => Number(item.id) === periodId);
    if (!period) return toast.error('Select a go-live payroll period.');
    const start = value(period, 'start_date');
    const cutoff = new Date(`${start.slice(0, 10)}T12:00:00Z`);
    cutoff.setUTCDate(cutoff.getUTCDate() - 1);
    const cutoffDate = cutoff.toISOString().slice(0, 10);
    setBusy(true);
    try {
      const result = await api.createOpeningBalanceBatch({ payroll_year: Number(cutoffDate.slice(0, 4)), go_live_period_id: periodId, cutoff_date: cutoffDate, source: 'MANUAL', ...(reference.trim() ? { reference: reference.trim() } : {}) });
      await balancesQuery.refetch();
      setSelectedBatch(Number(result.id));
      setCreatingBatch(false);
      setReference('');
      toast.success('Opening balance batch created.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not create the batch.'); }
    finally { setBusy(false); }
  };
  const saveConfiguration = async () => {
    if (!configPeriodId || !configReason.trim()) return toast.error('Choose a period and enter a reason.');
    setBusy(true);
    try {
      await api.configureOpeningBalances({ periodId: configPeriodId, enabled: configEnabled, tolerance: configTolerance, reason: configReason.trim() });
      await balancesQuery.refetch();
      setConfiguring(false);
      toast.success('Go-live configuration saved.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not update go-live settings.'); }
    finally { setBusy(false); }
  };
  const saveWorker = async () => {
    if (!workerForm) return;
    const fullName = value(workerForm, 'fullName').trim();
    const startDate = value(workerForm, 'startDate').trim();
    const relationshipBasis = value(workerForm, 'relationshipBasis').trim();
    if (!fullName || !/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !relationshipBasis) return toast.error('Enter a name, start date (YYYY-MM-DD), and relationship basis.');
    setBusy(true);
    try {
      const payload = { workerType, fullName, startDate, relationshipBasis, email: value(workerForm, 'email') || null, phone: value(workerForm, 'phone') || null, endDate: value(workerForm, 'endDate') || null, paymentTerms: value(workerForm, 'paymentTerms') || null };
      if (workerForm.id) {
        const reason = value(workerForm, 'reason').trim();
        if (!reason) throw new Error('Enter a reason for changing this engagement.');
        await api.updateExternalWorker(Number(workerForm.id), { ...payload, expectedUpdatedAt: workerForm.updatedAt, reason });
      } else await api.createExternalWorker(payload);
      await workersQuery.refetch();
      setWorkerForm(null);
      toast.success('External worker saved.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save the worker.'); }
    finally { setBusy(false); }
  };
  const decideObligation = async () => {
    if (!selectedObligation || !obligationDecision) return;
    if (!comment.trim()) return toast.error('Enter review evidence.');
    setBusy(true);
    try {
      await api.decideOpeningObligationBatch(selectedObligation, obligationDecision, comment.trim());
      await Promise.all([obligationsQuery.refetch(), obligationDetailQuery.refetch()]);
      setObligationDecision(null);
      setComment('');
      toast.success('Opening obligation reviewed.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not review the obligation.'); }
    finally { setBusy(false); }
  };
  const saveEmployee = async (preview: boolean) => {
    if (!selectedBatch || !selectedEmployee) return;
    if (!preview && !employeeReason.trim()) return toast.error('Enter the source or reason for this opening balance.');
    setBusy(true);
    try {
      const payload = { ytd: ytdDraft, reason: employeeReason.trim() };
      const result = preview ? await api.validateOpeningBalanceEmployee(selectedBatch, selectedEmployee, payload) : await api.saveOpeningBalanceEmployee(selectedBatch, selectedEmployee, payload);
      if (preview) {
        setPreviewIssues(rows(result.issues));
        toast.success(rows(result.issues).length ? 'Validation complete. Review the issues below.' : 'Validation passed.');
      } else {
        await Promise.all([rosterQuery.refetch(), employeeQuery.refetch()]);
        setSelectedEmployee(null);
        toast.success('Employee opening balance saved.');
      }
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save this employee.'); }
    finally { setBusy(false); }
  };
  const uploadWorkbook = async () => {
    if (!selectedBatch) return;
    const picked = await DocumentPicker.getDocumentAsync({ type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets[0]) return;
    const file = picked.assets[0];
    if (!file.name.toLowerCase().endsWith('.xlsx') || (file.size ?? 0) > 8 * 1024 * 1024) return toast.error('Choose an .xlsx file up to 8 MB.');
    setBusy(true);
    try {
      const result = await api.uploadOpeningBalanceWorkbook(selectedBatch, file);
      setImportJob(value(result, 'jobId'));
      toast.success('Workbook uploaded. Validation is running.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not upload the workbook.'); }
    finally { setBusy(false); }
  };
  const applyWorkbook = async (mode: 'REPLACE' | 'ADD_NEW') => {
    if (!importJob) return;
    Alert.alert('Apply opening balances', mode === 'REPLACE' ? 'Replace the batch values with this workbook?' : 'Add only employees not already in this batch?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Apply', onPress: () => { void (async () => {
        setBusy(true);
        try { await api.applyOpeningBalanceImport(importJob, mode); await Promise.all([importQuery.refetch(), rosterQuery.refetch(), balancesQuery.refetch()]); toast.success('Workbook applied.'); }
        catch (error) { toast.error(error instanceof Error ? error.message : 'Could not apply the workbook.'); }
        finally { setBusy(false); }
      })(); } },
    ]);
  };
  const saveReconciliation = async () => {
    if (!selectedBatch || !reconRow) return;
    if (!/^\d{1,16}(?:\.\d{1,2})?$/.test(filedAmount) || !reconEvidence.trim() || !reconReason.trim()) return toast.error('Enter a valid filed amount, source evidence, and reason.');
    setBusy(true);
    try {
      await api.saveOpeningBalanceReconciliation(selectedBatch, value(reconRow, 'field'), filedAmount, reconEvidence.trim(), reconReason.trim());
      await reconciliationQuery.refetch();
      setReconRow(null);
      toast.success('Filing total recorded.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not save reconciliation.'); }
    finally { setBusy(false); }
  };
  const previewEmployees = async () => {
    if (!importReason.trim()) return toast.error('Enter the reason for this import.');
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'text/comma-separated-values'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets[0]) return;
    const file = picked.assets[0];
    if (!/\.(xlsx|csv)$/i.test(file.name) || (file.size ?? 0) > 10 * 1024 * 1024) return toast.error('Choose a CSV or .xlsx file up to 10 MB.');
    setBusy(true);
    try {
      const preview = await api.previewEmployeeImport(file, { importMode, activationMode, processValidOnly, reason: importReason.trim() });
      setEmployeePreview(preview);
      setImportOutcome(null);
      setSelectedImportRows(rows(preview.rows).filter((row) => row.selectable === true).map((row) => Number(row.rowId)).filter(Number.isInteger));
      setPreviewPage(1);
      toast.success('Import preview ready. Review rows and warnings before confirming.');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not preview the import.'); }
    finally { setBusy(false); }
  };
  const confirmEmployees = () => {
    if (!employeePreview || !selectedImportRows.length) return;
    Alert.alert('Import employees', `Import ${selectedImportRows.length} selected employee rows?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', onPress: () => { void (async () => {
        setBusy(true);
        try {
          const result = await api.confirmEmployeeImport(value(employeePreview, 'batchId'), value(employeePreview, 'previewToken') || null, selectedImportRows);
          setImportOutcome(result);
          setEmployeePreview(null);
          toast.success('Employee import submitted.');
        } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not confirm the import.'); }
        finally { setBusy(false); }
      })(); } },
    ]);
  };
  const startDeviceSync = (kind: 'attendance' | 'credentials') => {
    const deviceId = syncDeviceId;
    if (!deviceId) return;
    if (kind === 'attendance' && !/^\d{4}-\d{2}-\d{2}$/.test(syncDate)) return toast.error('Use YYYY-MM-DD for the attendance date.');
    Alert.alert(
      kind === 'attendance' ? 'Pull attendance' : 'Import users and credentials',
      kind === 'attendance' ? `Queue an attendance pull for ${syncDate}?` : 'Start a full import of device users, fingerprints, and cards?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Start', onPress: () => { void (async () => {
          setBusy(true);
          try {
            const result = kind === 'attendance'
              ? await api.startHikvisionAttendancePull(deviceId, syncDate)
              : await api.startHikvisionDeviceImport(deviceId);
            const jobId = value(result, 'jobId', 'job_id', 'id');
            setSyncJobId(jobId || null);
            setSyncFeedback(jobId ? `Job ${jobId} queued.` : `Result: ${value(result, 'status') || 'Started'}`);
            await deviceStatusQuery.refetch();
          } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not start device sync.'); }
          finally { setBusy(false); }
        })(); } },
      ],
    );
  };
  const checkDeviceJob = async () => {
    if (!syncDeviceId || !syncJobId) return;
    setBusy(true);
    try {
      const result = await api.getHikvisionSyncJob(syncJobId, syncDeviceId);
      setSyncFeedback(`Job ${syncJobId}: ${value(result, 'status', 'state') || 'Unknown'}`);
      await deviceStatusQuery.refetch();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not check device sync.'); }
    finally { setBusy(false); }
  };

  const cardStyle = [styles.card, { backgroundColor: surface, borderColor: border }];
  const label = (text: string) => <Text style={[styles.label, { color: muted }]}>{text}</Text>;
  const body = (text: string) => <Text style={[styles.body, { color: foreground }]}>{text}</Text>;
  const empty = (text: string) => <View style={cardStyle}>{body(text)}</View>;
  const error = (query: { isError: boolean; error: Error | null }) => query.isError ? empty(query.error?.message || 'Could not load this section.') : null;
  const workerField = (key: string, caption: string, hint?: string) => <FluentInput label={caption} placeholder={hint} value={value(workerForm ?? {}, key)} onChangeText={(next) => setWorkerForm((current) => ({ ...current, [key]: next }))} />;

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: background }}>
      <MobileTopBar auth={auth} title="HR operations" showBackButton onBackPress={() => router.back()} />
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={accent} />} contentContainerStyle={styles.content}>
        <Text style={[styles.heading, { color: foreground }]}>HR operations</Text>
        <Text style={[styles.intro, { color: muted }]}>Payroll opening, worker records, and workforce reporting.</Text>
        {available.length === 0 ? empty('Your account does not have access to these HR operations.') : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {available.map((item) => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: active === item }} onPress={() => { setSection(item); setSelectedBatch(null); setSelectedObligation(null); setImportJob(null); }} style={[styles.tab, { borderColor: active === item ? accent : border, backgroundColor: active === item ? accent : surface }]}><Text style={{ color: active === item ? '#FFFFFF' : foreground, fontWeight: '700' }}>{({ balances: 'Opening balances', obligations: 'Opening obligations', workers: 'External workers', classification: 'Classification', imports: 'Employee import', attendance: 'Daily attendance', devices: 'Device sync' })[item]}</Text></Pressable>)}
        </ScrollView>

        {active === 'balances' ? <>
          {selectedBatch === null ? <>
            <View style={styles.sectionTop}><Text style={[styles.sectionTitle, { color: foreground }]}>Opening balance batches</Text>{canPrepare ? <FluentButton size="small" onPress={() => setCreatingBatch(true)}>New batch</FluentButton> : null}</View>
            {error(balancesQuery)}
            {balancesQuery.data ? <View style={cardStyle}>{label('GO-LIVE SETTINGS')}{body(record(balancesQuery.data.settings).opening_balance_v2 ? 'Opening balances enabled' : 'Opening balances disabled')}{label(`Go-live period: ${value(record(balancesQuery.data.settings), 'go_live_period_id') || 'Not set'} · Variance tolerance: ${value(record(balancesQuery.data.settings), 'variance_tolerance') || '—'}`)}{canConfigure ? <FluentButton size="small" appearance="secondary" onPress={() => { const settings = record(balancesQuery.data?.settings); setConfigPeriodId(Number(settings.go_live_period_id) || null); setConfigEnabled(settings.opening_balance_v2 === true); setConfigTolerance(value(settings, 'variance_tolerance') || '1000'); setConfigReason(''); setConfiguring(true); }}>Configure</FluentButton> : null}</View> : null}
            {!balancesQuery.isLoading && !balancesQuery.isError && balances.length === 0 ? empty('No opening balance batches yet.') : null}
            {balances.map((batch) => <Pressable key={value(batch, 'id')} onPress={() => { setSelectedBatch(Number(batch.id)); setImportJob(null); setSearch(''); setPage(1); }} style={cardStyle}><View style={styles.row}><View style={{ flex: 1 }}>{body(value(batch, 'reference') || `Batch #${batch.id}`)}{label(`Payroll year ${value(batch, 'payroll_year')} · ${value(batch, 'status')}`)}{label(`${value(batch, 'rows') || '0'} employees · ${value(batch, 'errors') || '0'} errors · ${value(batch, 'warnings') || '0'} warnings`)}</View><ChevronRight color={muted} size={18} /></View></Pressable>)}
          </> : <>
            <FluentButton appearance="subtle" onPress={() => setSelectedBatch(null)}>Back to batches</FluentButton>
            {error(detailQuery)}
            <View style={cardStyle}>{label('OPENING BALANCE BATCH')}{body(value(currentBatch, 'reference') || `Batch #${selectedBatch}`)}{label(`Status: ${value(currentBatch, 'status')} · Cutoff: ${value(currentBatch, 'cutoff_date')}`)}</View>
            <View style={styles.actions}>
              <FluentButton size="small" appearance="secondary" onPress={async () => { try { const result = await api.validateOpeningBalanceBatch(selectedBatch); Alert.alert('Validation', JSON.stringify(result.issues ?? result).slice(0, 900)); } catch (e) { toast.error(e instanceof Error ? e.message : 'Validation failed.'); } }}>Validate</FluentButton>
              {canPrepare && ['DRAFT', 'RETURNED'].includes(value(currentBatch, 'status')) ? <FluentButton size="small" onPress={() => setBatchAction('submit')}>Submit</FluentButton> : null}
              {canReview && value(currentBatch, 'status') === 'SUBMITTED' ? <FluentButton size="small" appearance="secondary" onPress={() => setBatchAction('return')}>Return</FluentButton> : null}
              {canApprove && value(currentBatch, 'status') === 'SUBMITTED' ? <FluentButton size="small" onPress={() => setBatchAction('approve')}>Approve and lock</FluentButton> : null}
            </View>
            {canPrepare && ['DRAFT', 'RETURNED'].includes(value(currentBatch, 'status')) ? <View style={cardStyle}><Text style={[styles.sectionTitle, { color: foreground }]}>Import workbook</Text>{label('Upload the payroll opening balance template as an .xlsx file (up to 8 MB). Review validation before applying it.')}<FluentButton appearance="secondary" loading={busy} onPress={() => void uploadWorkbook()}>Choose workbook</FluentButton>{importJob ? <>{label(`Import status: ${value(importQuery.data ?? {}, 'status') || 'Checking…'}`)}{error(importQuery)}{rows(importQuery.data?.issues).map((issue, index) => <Text key={index} style={[styles.label, { color: issue.level === 'ERROR' ? COLORS.error : muted }]}>{value(issue, 'message')}</Text>)}{value(importQuery.data ?? {}, 'status') === 'READY' && !rows(importQuery.data?.issues).some((issue) => issue.level === 'ERROR') ? <View style={styles.actions}><FluentButton size="small" appearance="secondary" loading={busy} onPress={() => void applyWorkbook('ADD_NEW')}>Add new</FluentButton><FluentButton size="small" loading={busy} onPress={() => void applyWorkbook('REPLACE')}>Replace batch</FluentButton></View> : null}</> : null}</View> : null}
            <Text style={[styles.sectionTitle, { color: foreground }]}>Reconciliation</Text>
            {error(reconciliationQuery)}
            {rows(reconciliationQuery.data?.rows).map((item, index) => <Pressable key={`${value(item, 'field')}-${index}`} onPress={() => { if (userPermissions.includes('payroll:ob-review') && value(currentBatch, 'status') === 'SUBMITTED') { setReconRow(item); setFiledAmount(value(item, 'filed_amount')); setReconEvidence(value(item, 'evidence')); setReconReason(''); } }} style={cardStyle}>{body(titleCase(value(item, 'field') || `Item ${index + 1}`))}{label(`Loaded: ${value(item, 'loaded')} · Filed: ${value(item, 'filed_amount') || 'Not entered'}`)}{label(`Result: ${value(item, 'result') || 'Pending'} · Difference: ${value(item, 'difference') || '—'}`)}</Pressable>)}
            <Text style={[styles.sectionTitle, { color: foreground }]}>Employees</Text>
            <FluentInput placeholder="Search name or employee number" value={search} onChangeText={(next) => { setSearch(next); setPage(1); }} />
            {error(rosterQuery)}
            {rows(rosterQuery.data?.rows).map((employee) => <Pressable key={value(employee, 'id', 'employee_id')} onPress={() => setSelectedEmployee(Number(employee.id ?? employee.employee_id))} style={cardStyle}>{body(value(employee, 'full_name', 'name') || [value(employee, 'first_name'), value(employee, 'last_name')].join(' ').trim())}{label(`${value(employee, 'employee_no')} · ${value(employee, 'validation_status') || 'Not loaded'}`)}{label(`Gross ${value(employee, 'gross') || '—'} · Net ${value(employee, 'net_pay') || '—'}`)}</Pressable>)}
            <View style={styles.actions}><FluentButton size="small" appearance="secondary" disabled={page <= 1} onPress={() => setPage((current) => current - 1)}>Previous</FluentButton>{label(`Page ${page}`)}<FluentButton size="small" appearance="secondary" disabled={rows(rosterQuery.data?.rows).length < 25} onPress={() => setPage((current) => current + 1)}>Next</FluentButton></View>
          </>}
        </> : null}

        {active === 'obligations' ? <>
          {selectedObligation !== null ? <FluentButton appearance="subtle" onPress={() => setSelectedObligation(null)}>Back to obligations</FluentButton> : null}
          <Text style={[styles.sectionTitle, { color: foreground }]}>Opening obligations</Text>
          {error(obligationsQuery)}
          {selectedObligation === null ? <>
            {body('Legacy payroll liabilities and their review status.')}
            {rows(obligationsQuery.data?.batches).map((batch) => <Pressable key={value(batch, 'id')} onPress={() => setSelectedObligation(Number(batch.id))} style={cardStyle}>{body(value(batch, 'reference') || `Batch #${batch.id}`)}{label(`Status: ${value(batch, 'status')} · Go live: ${value(batch, 'go_live_on')}`)}</Pressable>)}
            {!obligationsQuery.isLoading && !obligationsQuery.isError && rows(obligationsQuery.data?.batches).length === 0 ? empty('No opening obligation batches yet.') : null}
          </> : <>
            {error(obligationDetailQuery)}
            <View style={cardStyle}>{body(value(record(obligationDetailQuery.data?.batch), 'reference') || `Batch #${selectedObligation}`)}{label(`Status: ${value(record(obligationDetailQuery.data?.batch), 'status')}`)}</View>
            {rows(obligationDetailQuery.data?.lines).map((line) => <View key={value(line, 'id')} style={cardStyle}>{body(value(line, 'detail', 'kind') || `Liability #${line.id}`)}{label(`Employee ${value(line, 'employee_no') || '—'} · Amount ${value(line, 'amount') || '—'}`)}</View>)}
            {(userPermissions.includes('payroll:runs-approve') || userPermissions.includes('payroll:workflow-manage')) && value(record(obligationDetailQuery.data?.batch), 'status') === 'STAGED' ? <View style={styles.actions}><FluentButton size="small" onPress={() => setObligationDecision('POST')}>Post</FluentButton><FluentButton size="small" appearance="secondary" onPress={() => setObligationDecision('REJECT')}>Reject</FluentButton></View> : null}
          </>}
        </> : null}

        {active === 'workers' ? <>
          <View style={styles.sectionTop}><Text style={[styles.sectionTitle, { color: foreground }]}>External workers</Text>{canManageWorkers ? <FluentButton size="small" onPress={() => { setWorkerType(workerTypes[0]); setWorkerForm({}); }}>Add worker</FluentButton> : null}</View>
          {error(workersQuery)}
          {workerRecords.map((worker) => <Pressable key={value(worker, 'id')} onPress={() => { if (canManageWorkers) { setWorkerType(value(worker, 'workerType')); setWorkerForm({ ...worker, reason: '' }); } }} style={cardStyle}>{body(value(worker, 'fullName'))}{label(`${titleCase(value(worker, 'workerType'))} · ${value(worker, 'startDate')} to ${value(worker, 'endDate') || 'ongoing'}`)}{label(value(worker, 'relationshipBasis'))}</Pressable>)}
          {!workersQuery.isLoading && !workersQuery.isError && workerRecords.length === 0 ? empty('No external workers recorded.') : null}
        </> : null}

        {active === 'classification' ? <>
          <Text style={[styles.sectionTitle, { color: foreground }]}>Employment classification</Text>
          <FluentInput label="As of date" placeholder="Today, or YYYY-MM-DD" value={asOfDraft} onChangeText={setAsOfDraft} />
          <FluentButton appearance="secondary" size="small" onPress={() => { if (asOfDraft && !/^\d{4}-\d{2}-\d{2}$/.test(asOfDraft)) return toast.error('Use YYYY-MM-DD for the reporting date.'); setAsOf(asOfDraft); }}>Apply date</FluentButton>
          {error(classificationQuery)}
          {classificationQuery.data ? <>
            <View style={cardStyle}>{label(`AS OF ${value(classificationQuery.data, 'as_of')}`)}{Object.entries(record(classificationQuery.data.counts)).map(([key, count]) => <View key={key} style={styles.metric}>{label(titleCase(key))}{body(count === null ? '—' : String(count))}</View>)}</View>
            {Object.entries(record(classificationQuery.data.groups)).map(([group, counts]) => <View key={group} style={cardStyle}>{body(titleCase(group))}{Object.entries(record(counts)).map(([key, count]) => <View key={key} style={styles.metric}>{label(titleCase(key))}{body(String(count))}</View>)}</View>)}
          </> : null}
        </> : null}

        {active === 'imports' ? <>
          <Text style={[styles.sectionTitle, { color: foreground }]}>Import employees</Text>
          {label('Preview a CSV or Excel file, review each row, then confirm the selected employees. The backend assigns employee numbers from the company sequence.')}
          {label('Import mode')}
          <View style={styles.actions}>{['CREATE_ONLY', 'UPDATE_EXISTING', 'CREATE_OR_UPDATE'].map((mode) => <FluentButton key={mode} size="small" appearance={importMode === mode ? 'primary' : 'secondary'} onPress={() => { setImportMode(mode); setEmployeePreview(null); }}>{titleCase(mode)}</FluentButton>)}</View>
          {label('Activation')}
          <View style={styles.actions}><FluentButton size="small" appearance={activationMode === 'CREATE_ONBOARDING' ? 'primary' : 'secondary'} onPress={() => { setActivationMode('CREATE_ONBOARDING'); setEmployeePreview(null); }}>New hires</FluentButton>{userPermissions.includes('employees:change-status') ? <FluentButton size="small" appearance={activationMode === 'MIGRATE_AS_ACTIVE' ? 'primary' : 'secondary'} onPress={() => { setActivationMode('MIGRATE_AS_ACTIVE'); setEmployeePreview(null); }}>Existing active staff</FluentButton> : null}</View>
          <View style={styles.actions}><FluentButton size="small" appearance={processValidOnly ? 'primary' : 'secondary'} onPress={() => { setProcessValidOnly(true); setEmployeePreview(null); }}>Import valid rows</FluentButton><FluentButton size="small" appearance={!processValidOnly ? 'primary' : 'secondary'} onPress={() => { setProcessValidOnly(false); setEmployeePreview(null); }}>Require all valid</FluentButton></View>
          <FluentInput label="Reason for import" value={importReason} onChangeText={(next) => { setImportReason(next); setEmployeePreview(null); }} />
          <FluentButton loading={busy} onPress={() => void previewEmployees()}>Choose file and preview</FluentButton>
          {importOutcome ? <View style={cardStyle}>{body('Import submitted')}{label(`Batch: ${value(importOutcome, 'batchId', 'batch_id')} · Status: ${value(importOutcome, 'status')}`)}</View> : null}
          {employeePreview ? <>
            <View style={cardStyle}>{body(`Preview: ${value(employeePreview, 'totalRows')} rows`)}{label(`${value(employeePreview, 'validRows')} ready · ${value(employeePreview, 'invalidRows')} invalid · ${value(employeePreview, 'duplicateRows')} duplicates`)}{label(`Expires: ${value(employeePreview, 'previewExpiresAt')}`)}</View>
            {Array.isArray(employeePreview.fileWarnings) ? employeePreview.fileWarnings.map((warning, index) => <View key={index} style={[styles.card, { borderColor: COLORS.warning }]}>{body(typeof warning === 'string' ? warning : value(record(warning), 'message'))}</View>) : null}
            {rows(employeePreview.rows).slice((previewPage - 1) * 20, previewPage * 20).map((row, index) => {
              const rowId = Number(row.rowId);
              const selected = selectedImportRows.includes(rowId);
              const numberChange = record(row.numberChange ?? row.number_change);
              const nextNumber = value(numberChange, 'employeeNumber') || value(row, 'employeeNumber');
              const previousEmployeeNumber = value(numberChange, 'previousEmployeeNumber');
              const previousUserNumber = value(numberChange, 'previousUserNumber');
              const action = value(row, 'importAction');
              const annualLeave = value(row, 'annualLeaveBalance');
              const sickLeave = value(row, 'sickLeaveBalance');
              return (
                <Pressable
                  key={`${rowId}-${index}`}
                  onPress={() => {
                    if (row.selectable !== true || !Number.isInteger(rowId)) return;
                    setSelectedImportRows((current) => selected ? current.filter((id) => id !== rowId) : [...current, rowId]);
                  }}
                  style={[styles.card, { backgroundColor: surface, borderColor: selected ? accent : border }]}
                >
                  {body(`${selected ? '✓ ' : ''}${value(row, 'employeeName', 'identifier') || `Row ${value(row, 'rowNumber')}`}`)}
                  {label(`${action === 'CREATE' ? 'New employee' : action === 'UPDATE' ? 'Existing employee' : titleCase(value(row, 'status'))}`)}
                  {label(`Employee number: ${previousEmployeeNumber && previousEmployeeNumber !== nextNumber ? `${previousEmployeeNumber} → ` : ''}${nextNumber || 'Assigned by backend'}`)}
                  {previousUserNumber && previousUserNumber !== nextNumber ? label(`User number: ${previousUserNumber} → ${nextNumber}`) : null}
                  {annualLeave ? label(`Annual leave opening: ${annualLeave} days`) : null}
                  {sickLeave ? label(`Sick leave opening: ${sickLeave} days`) : null}
                  {rows(row.issues).map((issue, issueIndex) => <Text key={issueIndex} style={[styles.label, { color: issue.level === 'ERROR' ? COLORS.error : muted }]}>{value(issue, 'message')}</Text>)}
                </Pressable>
              );
            })}
            <View style={styles.actions}><FluentButton size="small" appearance="secondary" disabled={previewPage <= 1} onPress={() => setPreviewPage((current) => current - 1)}>Previous</FluentButton>{label(`Page ${previewPage} of ${Math.max(1, Math.ceil(rows(employeePreview.rows).length / 20))}`)}<FluentButton size="small" appearance="secondary" disabled={previewPage * 20 >= rows(employeePreview.rows).length} onPress={() => setPreviewPage((current) => current + 1)}>Next</FluentButton></View>
            {canExecuteImport ? <FluentButton loading={busy} disabled={selectedImportRows.length === 0} onPress={confirmEmployees}>{`Confirm ${selectedImportRows.length} selected rows`}</FluentButton> : label('An account with employee import execution permission must confirm this preview.')}
          </> : null}
        </> : null}

        {active === 'attendance' ? <>
          <Text style={[styles.sectionTitle, { color: foreground }]}>Daily attendance</Text>
          <View style={styles.actions}><FluentInput label="Attendance date" value={attendanceDateDraft} onChangeText={setAttendanceDateDraft} placeholder="YYYY-MM-DD" /><FluentButton size="small" appearance="secondary" onPress={() => { if (!/^\d{4}-\d{2}-\d{2}$/.test(attendanceDateDraft)) return toast.error('Use YYYY-MM-DD.'); setAttendancePage(1); setAttendanceDate(attendanceDateDraft); }}>Apply</FluentButton></View>
          {error(statusCountsQuery)}
          {statusCountsQuery.data ? <View style={cardStyle}>{body(`${value(statusCountsQuery.data, 'total') || '0'} employee records`)}{Object.entries(record(statusCountsQuery.data.counts)).map(([status, count]) => <View key={status} style={styles.metric}>{label(titleCase(status))}{body(String(count))}</View>)}</View> : null}
          {error(attendanceQuery)}
          {rows(attendanceQuery.data?.data).map((day, index) => { const employee = record(day.employee); return <View key={value(day, 'id') || String(index)} style={cardStyle}>{body([value(employee, 'firstName', 'first_name'), value(employee, 'lastName', 'last_name')].filter(Boolean).join(' ') || `Employee #${value(day, 'employeeId', 'employee_id')}`)}{label(`${value(employee, 'employeeNo', 'employee_no')} · ${titleCase(value(day, 'primaryStatus', 'primary_status', 'attendanceStatus', 'attendance_status'))}`)}{label(`Arrival: ${titleCase(value(day, 'arrivalStatus', 'arrival_status') || '—')} · Departure: ${titleCase(value(day, 'departureStatus', 'departure_status') || '—')}`)}{label(`Overtime: ${value(day, 'overtimeMinutes', 'overtime_minutes') || '0'} minutes`)}</View>; })}
          {!attendanceQuery.isLoading && !attendanceQuery.isError && rows(attendanceQuery.data?.data).length === 0 ? empty('No daily summaries for this date.') : null}
          <View style={styles.actions}><FluentButton size="small" appearance="secondary" disabled={attendancePage <= 1} onPress={() => setAttendancePage((current) => current - 1)}>Previous</FluentButton>{label(`Page ${attendancePage}`)}<FluentButton size="small" appearance="secondary" disabled={rows(attendanceQuery.data?.data).length < 25} onPress={() => setAttendancePage((current) => current + 1)}>Next</FluentButton></View>
        </> : null}

        {active === 'devices' ? <>
          <Text style={[styles.sectionTitle, { color: foreground }]}>Hikvision device sync</Text>
          {label('Import device people and credentials, or pull attendance for one date. Jobs run on the backend.')}
          {error(devicesQuery)}
          {rows(devicesQuery.data?.data).filter((device) => `${value(device, 'vendor_name')} ${value(device, 'integration_type')}`.toLowerCase().includes('hikvision')).map((device) => (
            <Pressable key={value(device, 'id')} onPress={() => { setSyncDeviceId(Number(device.id)); setSyncJobId(null); setSyncFeedback(''); }} style={[styles.card, { backgroundColor: surface, borderColor: syncDeviceId === Number(device.id) ? accent : border }]}>
              {body(value(device, 'device_name') || `Device #${device.id}`)}
              {label(`${value(device, 'device_code')} · ${titleCase(value(device, 'status'))}`)}
              {label(`Last sync: ${value(device, 'last_sync_at') || 'Not recorded'}`)}
            </Pressable>
          ))}
          {!devicesQuery.isLoading && !devicesQuery.isError && rows(devicesQuery.data?.data).filter((device) => `${value(device, 'vendor_name')} ${value(device, 'integration_type')}`.toLowerCase().includes('hikvision')).length === 0 ? empty('No Hikvision devices are available to this account.') : null}
          {syncDeviceId ? <View style={cardStyle}>
            {body(`Device #${syncDeviceId}`)}
            {error(deviceStatusQuery)}
            {deviceStatusQuery.data ? label(`Connection: ${value(deviceStatusQuery.data, 'connection_health', 'status') || 'Unknown'}`) : null}
            <FluentInput label="Attendance date" value={syncDate} onChangeText={setSyncDate} placeholder="YYYY-MM-DD" />
            <View style={styles.actions}>
              <FluentButton size="small" appearance="secondary" loading={busy} onPress={() => startDeviceSync('attendance')}>Pull attendance</FluentButton>
              <FluentButton size="small" appearance="secondary" loading={busy} onPress={() => startDeviceSync('credentials')}>Import people and credentials</FluentButton>
            </View>
            {syncFeedback ? label(syncFeedback) : null}
            {syncJobId ? <FluentButton size="small" appearance="secondary" loading={busy} onPress={() => void checkDeviceJob()}>Check job status</FluentButton> : null}
          </View> : null}
        </> : null}
      </ScrollView>

      <Modal visible={creatingBatch} transparent animationType="slide" onRequestClose={() => setCreatingBatch(false)}><View style={styles.overlay}><ScrollView style={[styles.sheet, { backgroundColor: surface }]} contentContainerStyle={styles.sheetContent}><Text style={[styles.sectionTitle, { color: foreground }]}>New opening balance batch</Text>{label('Choose the payroll period that will start after the opening balance cutoff.')}<View style={styles.options}>{periods.map((period) => <Pressable key={value(period, 'id')} onPress={() => setPeriodId(Number(period.id))} style={[styles.option, { borderColor: periodId === Number(period.id) ? accent : border }]}>{body(value(period, 'name') || `Period #${period.id}`)}{label(`${value(period, 'start_date')} – ${value(period, 'end_date')}`)}</Pressable>)}</View><FluentInput label="Reference (optional)" value={reference} onChangeText={setReference} /><View style={styles.actions}><FluentButton appearance="secondary" onPress={() => setCreatingBatch(false)}>Cancel</FluentButton><FluentButton loading={busy} onPress={() => void createBatch()}>Create batch</FluentButton></View></ScrollView></View></Modal>

      <Modal visible={configuring} transparent animationType="slide" onRequestClose={() => setConfiguring(false)}><View style={styles.overlay}><ScrollView style={[styles.sheet, { backgroundColor: surface }]} contentContainerStyle={styles.sheetContent}><Text style={[styles.sectionTitle, { color: foreground }]}>Go-live settings</Text>{label('Choose the first live payroll period. Changing this setting affects payroll readiness.')}<View style={styles.options}>{periods.map((period) => <Pressable key={value(period, 'id')} onPress={() => setConfigPeriodId(Number(period.id))} style={[styles.option, { borderColor: configPeriodId === Number(period.id) ? accent : border }]}>{body(value(period, 'name') || `Period #${period.id}`)}{label(value(period, 'start_date'))}</Pressable>)}</View><View style={styles.actions}><FluentButton size="small" appearance={configEnabled ? 'primary' : 'secondary'} onPress={() => setConfigEnabled(true)}>Enabled</FluentButton><FluentButton size="small" appearance={!configEnabled ? 'primary' : 'secondary'} onPress={() => setConfigEnabled(false)}>Disabled</FluentButton></View><FluentInput label="Variance tolerance" keyboardType="decimal-pad" value={configTolerance} onChangeText={setConfigTolerance} /><FluentInput label="Reason for change" value={configReason} onChangeText={setConfigReason} /><View style={styles.actions}><FluentButton appearance="secondary" onPress={() => setConfiguring(false)}>Cancel</FluentButton><FluentButton loading={busy} onPress={() => void saveConfiguration()}>Save settings</FluentButton></View></ScrollView></View></Modal>

      <Modal visible={batchAction !== null} transparent animationType="slide" onRequestClose={() => setBatchAction(null)}><View style={styles.overlay}><View style={[styles.sheet, styles.sheetContent, { backgroundColor: surface }]}><Text style={[styles.sectionTitle, { color: foreground }]}>{titleCase(batchAction ?? '')} batch</Text>{batchAction === 'approve' ? body('This locks the opening balances and posts them to payroll. Confirm only after reviewing reconciliation.') : null}<FluentInput label="Comment" value={comment} onChangeText={setComment} multiline /><View style={styles.actions}><FluentButton appearance="secondary" onPress={() => setBatchAction(null)}>Cancel</FluentButton><FluentButton loading={busy} onPress={() => void runBatchAction()}>Confirm</FluentButton></View></View></View></Modal>

      <Modal visible={obligationDecision !== null} transparent animationType="slide" onRequestClose={() => setObligationDecision(null)}><View style={styles.overlay}><View style={[styles.sheet, styles.sheetContent, { backgroundColor: surface }]}><Text style={[styles.sectionTitle, { color: foreground }]}>{obligationDecision === 'POST' ? 'Post opening obligations' : 'Reject opening obligations'}</Text><FluentInput label="Review evidence" value={comment} onChangeText={setComment} multiline /><View style={styles.actions}><FluentButton appearance="secondary" onPress={() => setObligationDecision(null)}>Cancel</FluentButton><FluentButton loading={busy} onPress={() => void decideObligation()}>Confirm</FluentButton></View></View></View></Modal>

      <Modal visible={workerForm !== null} transparent animationType="slide" onRequestClose={() => setWorkerForm(null)}><View style={styles.overlay}><ScrollView style={[styles.sheet, { backgroundColor: surface }]} contentContainerStyle={styles.sheetContent}><Text style={[styles.sectionTitle, { color: foreground }]}>{workerForm?.id ? 'Edit external worker' : 'Add external worker'}</Text>{workerField('fullName', 'Full name')}{label('Worker type')}<View style={styles.options}>{workerTypes.map((type) => <Pressable key={type} onPress={() => setWorkerType(type)} style={[styles.option, { borderColor: workerType === type ? accent : border }]}>{body(titleCase(type))}</Pressable>)}</View>{workerField('startDate', 'Start date', 'YYYY-MM-DD')}{workerField('endDate', 'End date (optional)', 'YYYY-MM-DD')}{workerField('relationshipBasis', 'Relationship basis')}{workerField('paymentTerms', 'Payment terms (optional)')}{workerField('email', 'Email (optional)')}{workerField('phone', 'Phone (optional)')}{workerForm?.id ? workerField('reason', 'Reason for change') : null}<View style={styles.actions}><FluentButton appearance="secondary" onPress={() => setWorkerForm(null)}>Cancel</FluentButton><FluentButton loading={busy} onPress={() => void saveWorker()}>Save worker</FluentButton></View></ScrollView></View></Modal>

      <Modal visible={selectedEmployee !== null} transparent animationType="slide" onRequestClose={() => setSelectedEmployee(null)}><View style={styles.overlay}><ScrollView style={[styles.sheet, { backgroundColor: surface }]} contentContainerStyle={styles.sheetContent}><Text style={[styles.sectionTitle, { color: foreground }]}>Employee opening balance</Text>{employeeQuery.isLoading ? body('Loading employee…') : null}{error(employeeQuery)}{employeeQuery.data ? <>{body([value(record(employeeQuery.data.employee), 'first_name'), value(record(employeeQuery.data.employee), 'last_name')].join(' ').trim())}{label(value(record(employeeQuery.data.employee), 'employee_no'))}<FluentInput label="Months covered" keyboardType="number-pad" value={value(ytdDraft, 'months_covered')} onChangeText={(next) => setYtdDraft((current) => ({ ...current, months_covered: next }))} /><Text style={[styles.label, { color: muted }]}>Pension fund</Text><View style={styles.actions}>{['NSSF', 'PSSSF', 'NONE'].map((fund) => <FluentButton key={fund} size="small" appearance={value(ytdDraft, 'pension_fund') === fund ? 'primary' : 'secondary'} onPress={() => setYtdDraft((current) => ({ ...current, pension_fund: fund }))}>{fund}</FluentButton>)}</View><FluentInput label="Pension member number" value={value(ytdDraft, 'pension_member_no')} onChangeText={(next) => setYtdDraft((current) => ({ ...current, pension_member_no: next }))} />{moneyFields.map((field) => <FluentInput key={field} label={titleCase(field)} keyboardType="decimal-pad" value={value(ytdDraft, field)} onChangeText={(next) => setYtdDraft((current) => ({ ...current, [field]: next }))} />)}{canPrepare ? <><FluentInput label="Source or reason" value={employeeReason} onChangeText={setEmployeeReason} multiline /><View style={styles.actions}><FluentButton appearance="secondary" loading={busy} onPress={() => void saveEmployee(true)}>Validate</FluentButton><FluentButton loading={busy} onPress={() => void saveEmployee(false)}>Save</FluentButton></View></> : null}{previewIssues.map((issue, index) => <View key={index} style={[styles.card, { borderColor: issue.level === 'ERROR' ? COLORS.error : border }]}>{body(value(issue, 'message'))}{label(value(issue, 'hint'))}</View>)}</> : null}<FluentButton appearance="subtle" onPress={() => setSelectedEmployee(null)}>Close</FluentButton></ScrollView></View></Modal>

      <Modal visible={reconRow !== null} transparent animationType="slide" onRequestClose={() => setReconRow(null)}><View style={styles.overlay}><View style={[styles.sheet, styles.sheetContent, { backgroundColor: surface }]}><Text style={[styles.sectionTitle, { color: foreground }]}>Reconcile {titleCase(value(reconRow ?? {}, 'field'))}</Text>{label(`Loaded amount: ${value(reconRow ?? {}, 'loaded')}`)}<FluentInput label="Filed amount" keyboardType="decimal-pad" value={filedAmount} onChangeText={setFiledAmount} /><FluentInput label="Source evidence" value={reconEvidence} onChangeText={setReconEvidence} /><FluentInput label="Reason for recording" value={reconReason} onChangeText={setReconReason} /><View style={styles.actions}><FluentButton appearance="secondary" onPress={() => setReconRow(null)}>Cancel</FluentButton><FluentButton loading={busy} onPress={() => void saveReconciliation()}>Save</FluentButton></View></View></View></Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  heading: { fontSize: 24, fontWeight: '700' },
  intro: { fontSize: 13, lineHeight: 19 },
  tabs: { gap: 8, paddingVertical: 4 },
  tab: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 13, paddingVertical: 9 },
  sectionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  card: { borderWidth: 1, borderRadius: 8, padding: 14, gap: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  body: { fontSize: 14, fontWeight: '600', lineHeight: 20 },
  label: { fontSize: 12, lineHeight: 18 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginVertical: 5 },
  metric: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 2 },
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#0008' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  sheetContent: { padding: 20, gap: 12 },
  options: { gap: 7 },
  option: { borderWidth: 1, borderRadius: 6, padding: 10 },
});
