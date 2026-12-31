import { showFluentDialog } from '../components/ui/fluent-dialog';
import React from 'react';
import { FluentInput } from '../components/ui/fluent-input';
import { FluentDateField } from '../components/ui/fluent-date-field';
import { useLocalSearchParams } from 'expo-router';
import { Image, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as IntentLauncher from 'expo-intent-launcher';
import * as FileSystem from 'expo-file-system/legacy';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { Text } from '../components/ui/text';
import { FluentActivityIndicator } from '../components/ui/fluent-activity-indicator';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentSheetHeader } from '../components/ui/fluent-sheet-header';
import { ArrowRightRegular, AttachRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-0';
import { CalendarRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-1';
import { CameraRegular, CheckmarkRegular, ChevronDownRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-2';
import { DocumentPdfRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-4';
import { ImageRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-5';
import { LinkRegular } from '../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-6';
import { useAuth } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { useAppAccent } from '../hooks/useAppAccent';
import { COLORS } from '../lib/config';
import { api, getFieldVisitOfflineScope } from '../lib/api';
import { createActivityRequestId, enqueueActivityTask, flushActivityTaskOutbox, listActivityTaskOutbox, removeActivityTaskOutboxItem, type QueuedActivityTask } from '../lib/activity-offline-queue';

type Row = Record<string, unknown>;
type EvidenceFile = { uri: string; name: string; size?: number; mimeType?: string };
const str = (v: unknown, fallback = '') => typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback;
const asRows = (value: unknown): Row[] => Array.isArray(value) ? value as Row[] : [];
const localDate = () => { const date = new Date(); return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'); };
const displayDate = (value: unknown) => {
  const raw = str(value).slice(0, 10);
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!parts) return raw;
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3])));
};

export default function ActivitiesScreen() {
  const auth = useAuth();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = React.useState<'reports' | 'tasks'>(params.view === 'tasks' ? 'tasks' : 'reports');
  const [reportView, setReportView] = React.useState<'today' | 'submitted'>(params.view === 'submitted' ? 'submitted' : 'today');
  const [submittedPage, setSubmittedPage] = React.useState(1);
  const [submittedTotalPages, setSubmittedTotalPages] = React.useState(1);
  const [rows, setRows] = React.useState<Row[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState(false);
  const [edit, setEdit] = React.useState<Row | null>(null);
  const [title, setTitle] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [outcome, setOutcome] = React.useState('');
  const [measureValue, setMeasureValue] = React.useState('');
  const [measureNumerator, setMeasureNumerator] = React.useState('');
  const [measureDenominator, setMeasureDenominator] = React.useState('');
  const [startTime, setStartTime] = React.useState('');
  const [endTime, setEndTime] = React.useState('');
  const [categories, setCategories] = React.useState<Row[]>([]);
  const [activityCategoryId, setActivityCategoryId] = React.useState('');
  const [categoryPickerOpen, setCategoryPickerOpen] = React.useState(false);
  const [categorySearch, setCategorySearch] = React.useState('');
  const [dueDate, setDueDate] = React.useState(localDate());
  const [summary, setSummary] = React.useState('');
  const [summaryOpen, setSummaryOpen] = React.useState(false);
  const [report, setReport] = React.useState<Row | null>(null);
  const [selectedReportId, setSelectedReportId] = React.useState<string | null>(null);
  const [assignments, setAssignments] = React.useState<Row[]>([]);
  const [assignmentError, setAssignmentError] = React.useState('');
  const [assignmentsLoading, setAssignmentsLoading] = React.useState(false);
  const [assignmentPickerOpen, setAssignmentPickerOpen] = React.useState(false);
  const [linkEntryId, setLinkEntryId] = React.useState<string | null>(null);
  const [linkReportId, setLinkReportId] = React.useState<string | null>(null);
  const [linkAssignmentId, setLinkAssignmentId] = React.useState('');
  const [editedMeasurement, setEditedMeasurement] = React.useState({ value: '', numerator: '', denominator: '' });
  const [assignmentSearch, setAssignmentSearch] = React.useState('');
  const [evidenceEntryId, setEvidenceEntryId] = React.useState<string | null>(null);
  const [editingEvidenceId, setEditingEvidenceId] = React.useState<string | null>(null);
  const [evidenceFile, setEvidenceFile] = React.useState<EvidenceFile | null>(null);
  const [uploadedEvidenceDocumentId, setUploadedEvidenceDocumentId] = React.useState<string | null>(null);
  const [previewImage, setPreviewImage] = React.useState<{ uri: string; name: string } | null>(null);
  const [queuedTasks, setQueuedTasks] = React.useState<QueuedActivityTask[]>([]);
  const [queueMessage, setQueueMessage] = React.useState('');

  const refreshQueue = React.useCallback(async () => {
    const scope = await getFieldVisitOfflineScope();
    if (scope) setQueuedTasks(await listActivityTaskOutbox(scope));
  }, []);
  const flushQueue = React.useCallback(async () => {
    const scope = await getFieldVisitOfflineScope();
    if (!scope || !(await NetInfo.fetch()).isConnected) return;
    const result = await flushActivityTaskOutbox(scope, async (task) => {
      await api.syncMyActivityTask(task.id, task.id, task.payload);
    });
    await refreshQueue();
    if (result.sent) setQueueMessage(`Synced ${result.sent} saved activity task${result.sent === 1 ? '' : 's'}.`);
    else if (result.needsReview) setQueueMessage(`${result.needsReview} activity task${result.needsReview === 1 ? '' : 's'} need review.`);
  }, [refreshQueue]);

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (view === 'tasks') {
        const [taskRows, categoryRows] = await Promise.all([
          api.listMyActivityTasks(),
          api.listMyActivityCategories(),
        ]);
        setRows(taskRows);
        setCategories(categoryRows);
      } else if (reportView === 'today') {
        const [todayReport, categoryRows] = await Promise.all([api.getMyActivityToday(), api.listMyActivityCategories()]);
        setRows([]);
        setReport(todayReport);
        setSummary(str(todayReport.employeeSummary ?? todayReport.employee_summary));
        setCategories(categoryRows);
        const reportDate = str(todayReport.activityDate ?? todayReport.activity_date).slice(0, 10);
        try {
          setAssignments(reportDate ? await api.listMyActivityKpiAssignments(reportDate) : []);
          setAssignmentError('');
        } catch (error) {
          setAssignments([]);
          setAssignmentError(error instanceof Error ? error.message : 'Eligible KPIs could not be loaded.');
        }
      } else {
        const [page, selected, categoryRows] = await Promise.all([
          api.listMyActivityReportsPage(submittedPage),
          selectedReportId ? api.getMyActivityReport(selectedReportId) : Promise.resolve(null),
          selectedReportId ? api.listMyActivityCategories() : Promise.resolve([]),
        ]);
        setRows(page.rows.filter((item) => str(item.status) !== 'DRAFT'));
        setSubmittedTotalPages(page.totalPages);
        setReport(selected);
        setCategories(categoryRows);
        setSummary(str(selected?.employeeSummary ?? selected?.employee_summary));
        const selectedDate = str(selected?.activityDate ?? selected?.activity_date).slice(0, 10);
        if (selectedDate && ['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(str(selected?.status))) {
          try { setAssignments(await api.listMyActivityKpiAssignments(selectedDate)); setAssignmentError(''); }
          catch (error) { setAssignments([]); setAssignmentError(error instanceof Error ? error.message : 'Eligible KPIs could not be loaded.'); }
        } else setAssignments([]);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Activities could not be loaded.');
      setRows([]);
      if (view === 'reports') setReport(null);
    } finally { setLoading(false); }
  }, [view, reportView, submittedPage, selectedReportId]);
  React.useEffect(() => { void refresh(); }, [refresh]);
  React.useEffect(() => {
    void refreshQueue(); void flushQueue();
    const unsubscribe = NetInfo.addEventListener((state) => { if (state.isConnected) void flushQueue(); });
    return unsubscribe;
  }, [flushQueue, refreshQueue]);
  React.useEffect(() => {
    if (params.view === 'tasks') setView('tasks');
    else if (params.view === 'reports' || params.view === 'submitted') { setView('reports'); setReportView(params.view === 'submitted' ? 'submitted' : 'today'); }
  }, [params.view]);

  const startCreate = () => { setEdit(null); setTitle(''); setDescription(''); setOutcome(''); setMeasureValue(''); setMeasureNumerator(''); setMeasureDenominator(''); setStartTime(''); setEndTime(''); setActivityCategoryId(''); setLinkAssignmentId(''); setDueDate(localDate()); setForm(true); };
  const startEdit = (row: Row) => { setEdit(row); setTitle(str(row.title)); setDescription(str(row.description)); setActivityCategoryId(str(row.activityCategoryId ?? row.activity_category_id)); setDueDate(str(row.dueDate ?? row.due_date, localDate()).slice(0, 10)); setForm(true); };
  const save = async () => {
    if (!title.trim() || !description.trim()) { showFluentDialog('Required fields', 'Enter a title and description.'); return; }
    if (view === 'reports' && !activityCategoryId) { showFluentDialog('Category required', 'Choose an activity category.'); return; }
    const selectedCategory = categories.find((item) => str(item.id) === activityCategoryId);
    if (view === 'reports' && (selectedCategory?.requiresOutcome === true || selectedCategory?.requires_outcome === true) && !outcome.trim()) { showFluentDialog('Outcome required', 'Enter the outcome for this activity category.'); return; }
    if (view === 'reports' && (selectedCategory?.requiresTime === true || selectedCategory?.requires_time === true) && (![startTime, endTime].every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) || endTime <= startTime)) { showFluentDialog('Valid time required', 'Enter start and end times as HH:mm, with the end after the start.'); return; }
    const linkedAssignment = assignments.find((item) => str(item.id) === linkAssignmentId);
    const aggregation = str(linkedAssignment?.activityAggregation, 'manual');
    let kpiMeasurement: Record<string, number> | undefined;
    if (view === 'reports' && linkAssignmentId && aggregation === 'sum' && measureValue.trim()) {
      const value = Number(measureValue);
      if (!Number.isFinite(value)) { showFluentDialog('Invalid KPI value', 'Enter a finite numeric contribution.'); return; }
      kpiMeasurement = { value };
    }
    if (view === 'reports' && linkAssignmentId && aggregation === 'ratio' && (measureNumerator.trim() || measureDenominator.trim())) {
      const numerator = Number(measureNumerator);
      const denominator = Number(measureDenominator);
      if (!measureNumerator.trim() || !measureDenominator.trim() || !Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator < 0 || numerator > denominator) {
        showFluentDialog('Invalid KPI counts', 'Enter non-negative numerator and denominator counts; the numerator cannot exceed the denominator.'); return;
      }
      kpiMeasurement = { numerator, denominator };
    }
    setBusy(true);
    try {
      const payload = { activity_date: localDate(), title: title.trim(), description: description.trim(), due_date: dueDate, activity_category_id: activityCategoryId ? Number(activityCategoryId) : undefined };
      if (view === 'tasks' && edit) {
        const reportId = str(edit.report_id ?? edit.reportId);
        const entryId = str(edit.id);
        await api.updateMyActivityEntry(reportId, entryId, { title: title.trim(), description: description.trim(), due_date: dueDate, activity_category_id: activityCategoryId ? Number(activityCategoryId) : undefined, status: 'PLANNED' });
      } else if (view === 'tasks') {
        const requestId = createActivityRequestId();
        try {
          if (!(await NetInfo.fetch()).isConnected) throw new Error('Offline; queue this task for sync.');
          await api.syncMyActivityTask(requestId, requestId, payload);
        } catch (error) {
          const status = typeof error === 'object' && error !== null && 'status' in error ? Number((error as { status?: unknown }).status) : undefined;
          if (status && status >= 400 && status < 500 && status !== 401 && status !== 429) throw error;
          const scope = await getFieldVisitOfflineScope();
          if (!scope) throw error;
          await enqueueActivityTask(scope, payload, requestId);
          setQueueMessage('Activity saved securely on this device and will sync when connected.');
          await refreshQueue();
        }
      } else {
        if (!report?.id) throw new Error('Open a daily report before adding an activity.');
        await api.addMyActivityEntry(str(report.id), { activity_category_id: Number(activityCategoryId), kpi_assignment_id: linkAssignmentId ? Number(linkAssignmentId) : null, kpi_measurement: kpiMeasurement, title: title.trim(), description: description.trim(), outcome: outcome.trim() || undefined, status: 'COMPLETED', completion_percentage: 100, ...((selectedCategory?.requiresTime === true || selectedCategory?.requires_time === true) ? { planned_start_time: `${reportDate}T${startTime}:00`, planned_end_time: `${reportDate}T${endTime}:00` } : {}) });
      }
      setForm(false); await refresh();
    } catch (error) { showFluentDialog('Could not save activity', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const saveLink = async (confirmed = false) => {
    const targetReportId = linkReportId ?? str(report?.id);
    if (!targetReportId || !linkEntryId) return false;
    const entry = [...asRows(report?.entries), ...rows].find((item) => str(item.id) === linkEntryId);
    const changingKpi = str(entry?.kpiAssignmentId ?? entry?.kpi_assignment_id) !== linkAssignmentId;
    const mode = str(assignments.find((item) => str(item.id) === linkAssignmentId)?.activityAggregation);
    let measurement: Record<string, number> | null | undefined = changingKpi ? null : undefined;
    if (view === 'reports' && mode === 'sum') {
      const value = Number(editedMeasurement.value);
      if (editedMeasurement.value.trim() && !Number.isFinite(value)) {
        showFluentDialog('Invalid KPI contribution', 'Enter a valid number.');
        return false;
      }
      measurement = editedMeasurement.value.trim() ? { value } : null;
    } else if (view === 'reports' && mode === 'ratio') {
      const { numerator: completed, denominator: eligible } = editedMeasurement;
      const numerator = Number(completed), denominator = Number(eligible);
      if (completed.trim() || eligible.trim()) {
        if (!completed.trim() || !eligible.trim() || !Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator < 0 || numerator > denominator) {
          showFluentDialog('Invalid KPI counts', 'Enter valid completed and eligible counts.');
          return false;
        }
        measurement = { numerator, denominator };
      } else measurement = null;
    }
    if (measurement === null && entry?.kpiMeasurement && !confirmed) {
      showFluentDialog('Remove KPI measurement?', 'This removes the activity’s recorded KPI measurement.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove measurement', onPress: () => { void saveLink(true).then((saved) => { if (saved) setAssignmentPickerOpen(false); }); } },
      ]);
      return false;
    }
    setBusy(true);
    try {
      await api.updateMyActivityEntry(targetReportId, linkEntryId, { kpi_assignment_id: linkAssignmentId ? Number(linkAssignmentId) : null, ...(measurement !== undefined ? { kpi_measurement: measurement } : {}) });
      setLinkEntryId(null);
      setLinkReportId(null);
      await refresh();
      return true;
    } catch (error) { showFluentDialog('Could not update KPI link', error instanceof Error ? error.message : 'Try again.'); return false; }
    finally { setBusy(false); }
  };
  const openTaskKpi = async (task: Row) => {
    if (!['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(str(task.report_status ?? task.reportStatus))) {
      showFluentDialog('Report locked', 'A task can be linked to a KPI while its daily report is a draft or returned for correction.');
      return;
    }
    const taskDate = str(task.activity_date ?? task.activityDate).slice(0, 10);
    const taskReportId = str(task.report_id ?? task.reportId);
    if (!taskDate || !taskReportId) { showFluentDialog('Task unavailable', 'This task is missing its reporting date or report.'); return; }
    setLinkEntryId(str(task.id));
    setLinkReportId(taskReportId);
    setLinkAssignmentId(str(task.kpiAssignmentId ?? task.kpi_assignment_id));
    setAssignmentSearch('');
    setAssignmentError('');
    setAssignments([]);
    setAssignmentsLoading(true);
    setAssignmentPickerOpen(true);
    try { setAssignments(await api.listMyActivityKpiAssignments(taskDate)); }
    catch (error) { setAssignmentError(error instanceof Error ? error.message : 'Eligible KPIs could not be loaded.'); }
    finally { setAssignmentsLoading(false); }
  };
  const openEvidence = (entryId: string, evidenceId: string | null = null) => {
    setEvidenceEntryId(entryId);
    setEditingEvidenceId(evidenceId);
    setEvidenceFile(null);
    setUploadedEvidenceDocumentId(null);
  };
  const closeEvidence = () => {
    setEvidenceEntryId(null);
    setEditingEvidenceId(null);
    setEvidenceFile(null);
    setUploadedEvidenceDocumentId(null);
  };
  const pickEvidencePdf = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: 'application/pdf', copyToCacheDirectory: true, multiple: false });
      if (result.canceled || !result.assets[0]) return;
      setEvidenceFile({ ...result.assets[0], mimeType: 'application/pdf' });
      setUploadedEvidenceDocumentId(null);
    } catch (error) { showFluentDialog('Could not choose PDF', error instanceof Error ? error.message : 'Try again.'); }
  };
  const pickEvidenceImage = async (source: 'camera' | 'gallery') => {
    try {
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) { showFluentDialog('Camera permission needed', 'Allow camera access to take a photo of your evidence.'); return; }
      }
      const result = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      setEvidenceFile({ uri: asset.uri, name: asset.fileName || `${source}-${Date.now()}.jpg`, size: asset.fileSize, mimeType: asset.mimeType || 'image/jpeg' });
      setUploadedEvidenceDocumentId(null);
    } catch (error) { showFluentDialog(`Could not open ${source}`, error instanceof Error ? error.message : 'Try again.'); }
  };
  const attachEvidence = async () => {
    if (!evidenceEntryId || (!evidenceFile && !uploadedEvidenceDocumentId)) return;
    setBusy(true);
    try {
      let documentId = uploadedEvidenceDocumentId;
      if (!documentId && evidenceFile) {
        const info = await FileSystem.getInfoAsync(evidenceFile.uri);
        const size = evidenceFile.size ?? (info.exists ? info.size : 0);
        if (!size || size > 10 * 1024 * 1024) throw new Error('Choose a file that is 10 MB or smaller.');
        const uploaded = await api.uploadMyActivityEvidenceDocument({ title: evidenceFile.name.slice(0, 255), file: { fileName: evidenceFile.name, fileSize: size, mimeType: evidenceFile.mimeType ?? 'application/octet-stream', fileString: await FileSystem.readAsStringAsync(evidenceFile.uri, { encoding: FileSystem.EncodingType.Base64 }) } });
        documentId = str(uploaded.id ?? (uploaded.data as Row | undefined)?.id);
        if (!documentId) throw new Error('File uploaded, but its document reference was unavailable. Check My documents before trying again.');
        setUploadedEvidenceDocumentId(documentId);
      }
      if (editingEvidenceId) await api.replaceMyActivityEvidence(evidenceEntryId, editingEvidenceId, documentId!);
      else await api.addMyActivityEvidence(evidenceEntryId, documentId!);
      closeEvidence();
      await refresh();
    }
    catch (error) { showFluentDialog('Could not attach evidence', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const viewEvidence = async (evidence: Row) => {
    const documentId = str(evidence.documentId ?? evidence.document_id);
    if (!documentId || !FileSystem.cacheDirectory) return;
    setBusy(true);
    try {
      const file = await api.downloadMyActivityEvidenceDocument(documentId);
      const name = str(evidence.fileName, file.fileName).replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${FileSystem.cacheDirectory}${documentId}-${name}`;
      await FileSystem.writeAsStringAsync(path, file.base64, { encoding: FileSystem.EncodingType.Base64 });
      if (file.mimeType.startsWith('image/')) setPreviewImage({ uri: path, name });
      else if (Platform.OS === 'android') await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: await FileSystem.getContentUriAsync(path), type: file.mimeType, flags: 1 });
      else showFluentDialog('Document viewer unavailable', 'This device cannot open the attached document here.');
    } catch (error) { showFluentDialog('Could not open evidence', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const removeEvidence = (entryId: string, evidenceId: string) => showFluentDialog('Remove attachment?', 'The file will be unlinked from this activity. It remains in My documents.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: () => { void (async () => {
      setBusy(true);
      try { await api.removeMyActivityEvidence(entryId, evidenceId); await refresh(); }
      catch (error) { showFluentDialog('Could not remove attachment', error instanceof Error ? error.message : 'Try again.'); }
      finally { setBusy(false); }
    })(); } },
  ]);
  const remove = (row: Row) => showFluentDialog('Delete activity?', 'This activity will be removed from your draft report.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => { void (async () => {
      try { await api.deleteMyActivityEntry(str(row.report_id ?? row.reportId), str(row.id)); await refresh(); }
      catch (error) { showFluentDialog('Could not delete activity', error instanceof Error ? error.message : 'Try again.'); }
    })(); } },
  ]);
  const submit = async () => {
    const id = str(report?.id);
    if (!id) return;
    if (!summary.trim()) { showFluentDialog('Summary required', 'Add a summary before submitting the report.'); return; }
    setBusy(true);
    try { await api.submitMyActivityReport(id, { employee_summary: summary.trim(), client_request_id: createActivityRequestId() }); setSummaryOpen(false); setSummary(''); await refresh(); }
    catch (error) { showFluentDialog('Could not submit report', error instanceof Error ? error.message : 'Try again.'); }
    finally { setBusy(false); }
  };
  const discardQueuedTask = async (id: string) => {
    const scope = await getFieldVisitOfflineScope();
    if (!scope) return;
    await removeActivityTaskOutboxItem(scope, id);
    await refreshQueue();
  };

  const bg = isDark ? COLORS.backgroundDark : COLORS.background;
  const fg = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const editableReport = report && ['DRAFT', 'RETURNED_FOR_CORRECTION'].includes(str(report.status));
  const reportEntries = asRows(report?.entries);
  const reportDate = str(report?.activityDate ?? report?.activity_date).slice(0, 10);
  const historyRows = view === 'tasks' || (reportView === 'submitted' && !selectedReportId) ? rows : [];
  const filteredAssignments = assignments.filter((item) => `${str(item.name)} ${str(item.periodLabel)}`.toLowerCase().includes(assignmentSearch.trim().toLowerCase()));
  const filteredCategories = categories.filter((item) => str(item.name).toLowerCase().includes(categorySearch.trim().toLowerCase()));
  const selectedCategory = categories.find((item) => str(item.id) === activityCategoryId);
  const selectedAssignment = assignments.find((item) => str(item.id) === linkAssignmentId);
  const inputStyle = [styles.input, { color: fg, backgroundColor: surface }];
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }]} edges={[]}>
      <MobileTopBar auth={auth} title="Daily activities" />
      <View style={[styles.tabs, { borderBottomColor: border }]}>
        {(['reports', 'tasks', 'submitted'] as const).map((item) => {
          const selected = item === 'tasks' ? view === 'tasks' : view === 'reports' && reportView === (item === 'reports' ? 'today' : 'submitted');
          return <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => { if (selected) return; setSelectedReportId(null); setReport(null); setRows([]); setForm(false); setView(item === 'tasks' ? 'tasks' : 'reports'); if (item !== 'tasks') setReportView(item === 'submitted' ? 'submitted' : 'today'); }} style={[styles.tab, selected && { borderBottomColor: accent }]}><Text style={[styles.tabText, { color: selected ? accent : muted }]}>{item === 'reports' ? 'Daily reports' : item === 'submitted' ? 'Submitted reports' : 'Tasks'}</Text></Pressable>;
        })}
      </View>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}>
        {queuedTasks.length > 0 ? <View style={styles.queueBox}>
          <Text style={[styles.copy, { color: fg }]}>{queuedTasks.filter((task) => task.status === 'QUEUED').length} task(s) waiting to sync; {queuedTasks.filter((task) => task.status === 'NEEDS_REVIEW').length} need review.</Text>
          {queuedTasks.some((task) => task.status === 'QUEUED') ? <Pressable onPress={() => void flushQueue()}><Text style={[styles.actionText, { color: accent }]}>Sync now</Text></Pressable> : null}
          {queueMessage ? <Text style={[styles.copy, { color: muted }]}>{queueMessage}</Text> : null}
          {queuedTasks.filter((task) => task.status === 'NEEDS_REVIEW').map((task) => <View key={task.id} style={styles.rowActions}><Text style={[styles.copy, { color: COLORS.error, flex: 1 }]}>{task.lastError ?? 'This task could not be synced.'}</Text><Pressable onPress={() => void discardQueuedTask(task.id)}><Text style={[styles.actionText, { color: COLORS.error }]}>Discard</Text></Pressable></View>)}
        </View> : queueMessage ? <Text style={[styles.copy, { color: muted }]}>{queueMessage}</Text> : null}
        <View style={styles.sectionBar}>
          <View style={styles.sectionTitleBlock}>
            <Text style={[styles.heading, { color: fg }]}>{view === 'tasks' ? 'My tasks' : reportView === 'today' ? 'Today’s report' : selectedReportId ? 'Report details' : 'Submitted reports'}</Text>
            <Text style={[styles.copy, { color: muted }]}>{view === 'tasks' ? 'Plan and track your own work.' : reportView === 'today' ? 'Record work, then send your daily summary.' : 'Review reports you have sent to your manager.'}</Text>
          </View>
          <View style={styles.actions}>
          {view === 'reports' && selectedReportId ? <FluentButton size="small" appearance="secondary" onPress={() => { setReport(null); setSelectedReportId(null); }}>All reports</FluentButton> : null}
          {(view === 'tasks' || editableReport) ? <FluentButton size="small" onPress={startCreate}>{view === 'reports' ? 'Add activity' : 'New task'}</FluentButton> : null}
          </View>
        </View>
        {loadError ? <View style={[styles.errorBox, { borderColor: COLORS.error }]}><Text style={[styles.copy, { color: COLORS.error, flex: 1 }]}>{loadError}</Text><Pressable accessibilityRole="button" onPress={() => void refresh()}><Text style={[styles.actionText, { color: accent }]}>Retry</Text></Pressable></View> : null}
        {view === 'reports' && report ? <View style={[styles.reportOverview, { borderColor: border, backgroundColor: surface }]}>
          <View style={styles.reportHeading}><CalendarRegular width={20} height={20} primaryFill={accent} /><Text style={[styles.heading, { color: fg, flex: 1 }]}>{selectedReportId ? 'Daily report' : 'Current report'} · {displayDate(reportDate) || 'Date unavailable'}</Text><Text style={[styles.reportStatus, { color: accent }]}>{str(report.status).replaceAll('_', ' ')}</Text></View>
          <Text style={[styles.copy, { color: muted }]}>{reportEntries.length} {reportEntries.length === 1 ? 'activity' : 'activities'} recorded</Text>
          {str(report.status) === 'RETURNED_FOR_CORRECTION' && str(report.managerComments ?? report.manager_comments) ? <Text style={[styles.copy, { color: fg }]}>Manager’s return reason: {str(report.managerComments ?? report.manager_comments)}</Text> : null}
          {reportEntries.map((entry, index) => {
            const entryId = str(entry.id, String(index));
            const linkedId = str(entry.kpiAssignmentId ?? entry.kpi_assignment_id);
            const linkedName = str(entry.kpi_assignment_name) || str(assignments.find((item) => str(item.id) === linkedId)?.name);
            const evidenceRows = asRows(entry.evidence);
            return <View key={entryId} style={[styles.entry, { borderTopColor: border }]}>
              <View style={styles.entryHeading}><Text style={[styles.cardTitle, { color: fg, flex: 1 }]}>{str(entry.title, 'Activity')}</Text><Text style={[styles.copy, { color: muted }]}>{str(entry.status).replaceAll('_', ' ')}</Text></View>
              <Text style={[styles.copy, { color: muted }]}>{str(entry.description)}</Text>
              {str(entry.outcome) ? <Text style={[styles.copy, { color: fg }]}>Outcome: {str(entry.outcome)}</Text> : null}
              {entry.kpiMeasurement && typeof entry.kpiMeasurement === 'object' ? <Text style={[styles.copy, { color: fg }]}>KPI measurement: {typeof (entry.kpiMeasurement as Record<string, unknown>).value === 'number' ? String((entry.kpiMeasurement as Record<string, unknown>).value) : `${String((entry.kpiMeasurement as Record<string, unknown>).numerator)} completed / ${String((entry.kpiMeasurement as Record<string, unknown>).denominator)} eligible`}</Text> : null}
              <View style={styles.entryLink}><LinkRegular width={16} height={16} primaryFill={linkedName ? accent : muted} /><Text style={[styles.copy, { color: linkedName ? accent : muted, flex: 1 }]}>{linkedName ? `Supports KPI: ${linkedName}` : 'No KPI linked'}</Text>{editableReport ? <Pressable accessibilityRole="button" accessibilityLabel={`Edit KPI details for ${str(entry.title, 'activity')}`} onPress={() => { const measurement = entry.kpiMeasurement as Record<string, unknown> | null | undefined; setEditedMeasurement({ value: String(measurement?.value ?? ""), numerator: String(measurement?.numerator ?? ""), denominator: String(measurement?.denominator ?? "") }); setLinkEntryId(entryId); setLinkReportId(null); setLinkAssignmentId(linkedId); setAssignmentSearch(''); setAssignmentPickerOpen(true); }}><Text style={[styles.actionText, { color: accent }]}>Edit KPI</Text></Pressable> : null}</View>
              <View style={styles.entryLink}><AttachRegular width={16} height={16} primaryFill={muted} /><Text style={[styles.copy, { color: muted, flex: 1 }]}>{evidenceRows.length} {evidenceRows.length === 1 ? 'attachment' : 'attachments'}</Text>{editableReport ? <Pressable accessibilityRole="button" accessibilityLabel={`Attach evidence to ${str(entry.title, 'activity')}`} onPress={() => openEvidence(entryId)}><Text style={[styles.actionText, { color: accent }]}>Add evidence</Text></Pressable> : null}</View>
              {evidenceRows.map((evidence, evidenceIndex) => {
                const evidenceId = str(evidence.id, String(evidenceIndex));
                const fileName = str(evidence.fileName ?? evidence.file_name, `Attachment ${evidenceIndex + 1}`);
                return <View key={evidenceId} style={[styles.attachmentRow, { borderColor: border }]}>
                  <Text style={[styles.attachmentName, { color: fg }]} numberOfLines={2}>{fileName}</Text>
                  <View style={styles.attachmentActions}>
                    <FluentButton size="small" appearance="subtle" onPress={() => void viewEvidence(evidence)} disabled={busy}>Open</FluentButton>
                    {editableReport ? <FluentButton size="small" appearance="subtle" onPress={() => openEvidence(entryId, evidenceId)} disabled={busy}>Replace</FluentButton> : null}
                    {editableReport ? <FluentButton size="small" appearance="subtle" onPress={() => removeEvidence(entryId, evidenceId)} disabled={busy}>Remove</FluentButton> : null}
                  </View>
                </View>;
              })}
            </View>;

          })}
          {!reportEntries.length ? <View style={styles.emptyReport}><CalendarRegular width={26} height={26} primaryFill={accent} /><Text style={[styles.cardTitle, { color: fg }]}>No activities yet</Text><Text style={[styles.copy, { color: muted, textAlign: 'center' }]}>Add work you completed today. You can link each activity to a KPI.</Text></View> : null}
          {str(report.employeeSummary ?? report.employee_summary) && !editableReport ? <Text style={[styles.copy, { color: fg }]}>Summary: {str(report.employeeSummary ?? report.employee_summary)}</Text> : null}
          <Text style={[styles.note, { color: muted }]}>Approved KPI measurements can suggest a final result when accumulation is configured. You choose the result before submitting.</Text>
        </View> : null}
        {view === 'reports' && editableReport ? <View style={styles.actions}><FluentButton size="small" onPress={() => setSummaryOpen(true)}>Submit report</FluentButton></View> : null}
        {loading ? <FluentActivityIndicator color={accent} /> : null}
        {!loading && !loadError && view === 'tasks' && !rows.length ? <View style={styles.emptyTasks}><CheckmarkRegular width={28} height={28} primaryFill={accent} /><Text style={[styles.cardTitle, { color: fg }]}>No tasks yet</Text><Text style={[styles.copy, { color: muted, textAlign: 'center' }]}>Create a task to plan work outside your daily report.</Text></View> : null}
        {view === 'reports' && reportView === 'submitted' && !selectedReportId && !loading && !loadError && !historyRows.length ? <Text style={[styles.copy, { color: muted }]}>No submitted reports on this page.</Text> : null}
        {!loading && !loadError ? historyRows.map((row, i) => <Pressable key={str(row.id, String(i))} accessibilityRole={view === 'reports' ? 'button' : undefined} onPress={view === 'reports' ? () => { setReport(null); setSelectedReportId(str(row.id)); setForm(false); } : undefined} style={[styles.card, { borderColor: border, backgroundColor: surface }]}>
          <View style={styles.listItemHeader}><Text style={[styles.cardTitle, { color: fg, flex: 1 }]}>{view === 'reports' ? displayDate(row.activityDate ?? row.activity_date) || 'Daily report' : str(row.title, 'Activity')}</Text>{view === 'reports' ? <ArrowRightRegular width={18} height={18} primaryFill={accent} /> : null}</View>
          <Text style={[styles.copy, { color: muted }]}>{view === 'reports' ? str(row.status).replaceAll('_', ' ') : `${str(row.status)}${str(row.dueDate ?? row.due_date) ? ` · due ${str(row.dueDate ?? row.due_date).slice(0, 10)}` : ''}`}</Text>
          {view === 'reports' ? <Text style={[styles.copy, { color: muted }]}>{asRows(row.entries).length} {asRows(row.entries).length === 1 ? 'activity' : 'activities'}{str(row.employeeSummary ?? row.employee_summary) ? ` · ${str(row.employeeSummary ?? row.employee_summary)}` : ''}</Text> : null}
          {view === 'tasks' && str(row.activity_category_name ?? row.activityCategoryName) ? <Text style={[styles.copy, { color: muted }]}>{str(row.activity_category_name ?? row.activityCategoryName)}</Text> : null}
          {view === 'tasks' && str(row.kpi_assignment_name) ? <View style={styles.entryLink}><LinkRegular width={15} height={15} primaryFill={accent} /><Text style={[styles.copy, { color: accent, flex: 1 }]}>{str(row.kpi_assignment_name)}</Text></View> : null}
          {view === 'tasks' ? <View style={styles.rowActions}><Pressable accessibilityRole="button" onPress={() => void openTaskKpi(row)}><Text style={[styles.actionText, { color: accent }]}>{str(row.kpiAssignmentId ?? row.kpi_assignment_id) ? 'Change KPI' : 'Add to KPI'}</Text></Pressable><Pressable onPress={() => startEdit(row)}><Text style={[styles.actionText, { color: accent }]}>Edit</Text></Pressable><Pressable onPress={() => remove(row)}><Text style={[styles.actionText, { color: COLORS.error }]}>Delete</Text></Pressable></View> : null}
        </Pressable>) : null}
        {view === 'reports' && reportView === 'submitted' && !selectedReportId && !loading && !loadError && submittedTotalPages > 1 ? <View style={styles.pagination}><FluentButton size="small" appearance="secondary" disabled={submittedPage === 1} onPress={() => setSubmittedPage((page) => Math.max(1, page - 1))}>Previous</FluentButton><Text style={[styles.copy, { color: muted }]}>Page {submittedPage} of {submittedTotalPages}</Text><FluentButton size="small" appearance="secondary" disabled={submittedPage >= submittedTotalPages} onPress={() => setSubmittedPage((page) => page + 1)}>Next</FluentButton></View> : null}
      </ScrollView>
      <Modal visible={summaryOpen} transparent animationType="fade" onRequestClose={() => setSummaryOpen(false)}><View style={styles.sheetOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close daily report summary" onPress={() => setSummaryOpen(false)} style={styles.sheetBackdrop} /><SafeAreaView edges={['bottom']} style={[styles.summarySheet, { backgroundColor: surface }]}><FluentSheetHeader title="Submit daily report" onClose={() => setSummaryOpen(false)} /><View style={styles.summaryContent}><Text style={[styles.copy, { color: muted }]}>Add a short summary of your work before sending this report for review. Approved measurements may suggest a KPI result when accumulation is configured. You choose the final result separately.</Text><FluentInput label="Daily summary" value={summary} onChangeText={setSummary} placeholder="What did you accomplish?" placeholderTextColor={muted} multiline wrapperStyle={styles.noInputMargin} style={[...inputStyle, styles.multiline]} /><View style={styles.actions}><FluentButton size="small" appearance="secondary" onPress={() => setSummaryOpen(false)}>Cancel</FluentButton><FluentButton size="small" loading={busy} onPress={() => void submit()}>Submit report</FluentButton></View></View></SafeAreaView></View></Modal>
      <Modal visible={form} transparent animationType="fade" onRequestClose={() => setForm(false)}><View style={styles.sheetOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close activity form" onPress={() => setForm(false)} style={styles.sheetBackdrop} /><SafeAreaView edges={['bottom']} style={[styles.activityFormSheet, { backgroundColor: surface }]}><FluentSheetHeader title={edit ? 'Edit activity' : view === 'reports' ? 'Add activity' : 'Create task'} onClose={() => setForm(false)} /><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.activityFormContent}>
        <View style={styles.form}>
          <FluentInput label="Activity title" value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={muted} style={inputStyle} />
          <View style={styles.field}><Text style={[styles.label, { color: fg }]}>Activity category {view === 'reports' ? '*' : '(optional)'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Choose activity category" onPress={() => { setCategorySearch(''); setCategoryPickerOpen(true); }} style={[styles.selectControl, { borderColor: activityCategoryId ? accent : border, backgroundColor: surface }]}><Text style={[styles.selectText, { color: activityCategoryId ? fg : muted }]} numberOfLines={1}>{str(selectedCategory?.name, 'Choose a category')}</Text><ChevronDownRegular width={18} height={18} primaryFill={accent} /></Pressable></View>
          {view === 'reports' ? <View style={styles.field}><Text style={[styles.label, { color: fg }]}>Related KPI (optional)</Text><Pressable accessibilityRole="button" accessibilityLabel="Choose related KPI" onPress={() => { setLinkEntryId(null); setAssignmentSearch(''); setAssignmentPickerOpen(true); }} style={[styles.selectControl, { borderColor: accent, backgroundColor: surface }]}><LinkRegular width={18} height={18} primaryFill={accent} /><Text style={[styles.selectText, { color: fg }]} numberOfLines={1}>{str(assignments.find((item) => str(item.id) === linkAssignmentId)?.name, 'No KPI linked')}</Text><ChevronDownRegular width={18} height={18} primaryFill={accent} /></Pressable><Text style={[styles.note, { color: muted }]}>Only KPIs whose reporting period includes {reportDate || 'this date'} are available.</Text></View> : null}
          {view === 'reports' && str(selectedAssignment?.activityAggregation) === 'sum' ? <FluentInput label={`KPI contribution (${str(selectedAssignment?.measurementUnit, 'value')}, optional)`} value={measureValue} onChangeText={setMeasureValue} keyboardType="decimal-pad" placeholder="Measured contribution" style={inputStyle} /> : null}
          {view === 'reports' && str(selectedAssignment?.activityAggregation) === 'ratio' ? <View><Text style={[styles.note, { color: muted }]}>Enter the completed and eligible counts for this activity. Only manager-approved entries contribute to the suggested percentage.</Text><FluentInput label="Completed count (optional)" value={measureNumerator} onChangeText={setMeasureNumerator} keyboardType="decimal-pad" style={inputStyle} /><FluentInput label="Eligible count (optional)" value={measureDenominator} onChangeText={setMeasureDenominator} keyboardType="decimal-pad" style={inputStyle} /></View> : null}
          <FluentInput label="Description" value={description} onChangeText={setDescription} placeholder="What did you do?" placeholderTextColor={muted} multiline style={[...inputStyle, styles.multiline]} />
          {view === 'reports' ? <FluentInput label={`Outcome${selectedCategory?.requiresOutcome === true || selectedCategory?.requires_outcome === true ? ' *' : ''}`} value={outcome} onChangeText={setOutcome} placeholder="Result of the activity" multiline style={[...inputStyle, styles.multiline]} /> : null}
          {view === 'reports' && (selectedCategory?.requiresTime === true || selectedCategory?.requires_time === true) ? <View style={styles.timeFields}><FluentInput label="Start time *" value={startTime} onChangeText={setStartTime} placeholder="HH:mm" style={inputStyle} wrapperStyle={styles.timeField} /><FluentInput label="End time *" value={endTime} onChangeText={setEndTime} placeholder="HH:mm" style={inputStyle} wrapperStyle={styles.timeField} /></View> : null}
          {view === 'reports' && (selectedCategory?.requiresEvidence === true || selectedCategory?.requires_evidence === true) ? <Text style={[styles.note, { color: muted }]}>This category requires evidence before submitting the report. Attach it to the activity after saving.</Text> : null}
          {view === 'tasks' ? <FluentDateField label="Due date" value={dueDate} onChange={setDueDate} clearable /> : null}
          <View style={styles.rowActions}><FluentButton size="small" appearance="secondary" onPress={() => setForm(false)}>Cancel</FluentButton><FluentButton size="small" loading={busy} onPress={() => void save()}>Save activity</FluentButton></View>
        </View>
      </ScrollView></SafeAreaView></View></Modal>
      <Modal visible={categoryPickerOpen} transparent animationType="fade" onRequestClose={() => setCategoryPickerOpen(false)}><View style={styles.sheetOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close activity categories" onPress={() => setCategoryPickerOpen(false)} style={styles.sheetBackdrop} /><SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: surface }]}><FluentSheetHeader title="Activity category" onClose={() => setCategoryPickerOpen(false)} /><FluentInput accessibilityLabel="Search categories" placeholder="Search categories" value={categorySearch} onChangeText={setCategorySearch} wrapperStyle={styles.sheetSearch} /><ScrollView keyboardShouldPersistTaps="handled">{view === 'tasks' ? <Pressable accessibilityRole="button" onPress={() => { setActivityCategoryId(''); setCategoryPickerOpen(false); }} style={[styles.sheetRow, { borderBottomColor: border }]}><Text style={[styles.selectText, { color: fg }]}>Uncategorized</Text></Pressable> : null}{filteredCategories.map((item) => <Pressable key={str(item.id)} accessibilityRole="button" accessibilityState={{ selected: activityCategoryId === str(item.id) }} onPress={() => { setActivityCategoryId(str(item.id)); setCategoryPickerOpen(false); }} style={[styles.sheetRow, { borderBottomColor: border }]}><Text style={[styles.selectText, { color: fg }]}>{str(item.name)}</Text>{activityCategoryId === str(item.id) ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable>)}{!filteredCategories.length ? <Text style={[styles.empty, { color: muted }]}>No categories match this search.</Text> : null}</ScrollView></SafeAreaView></View></Modal>
      <Modal visible={evidenceEntryId !== null} transparent animationType="fade" onRequestClose={closeEvidence}>
        <View style={styles.sheetOverlay}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close evidence attachment" onPress={closeEvidence} style={styles.sheetBackdrop} />
          <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: surface }]}>
            <FluentSheetHeader title={editingEvidenceId ? 'Replace evidence' : 'Attach evidence'} onClose={closeEvidence} />
            <View style={styles.attachmentContent}>
              <Text style={[styles.note, { color: muted }]}>{editingEvidenceId ? 'Choose a replacement. The current attachment stays linked until you save.' : 'Choose how to add evidence.'} PDF or image, up to 10 MB.</Text>
              <View style={styles.evidenceChoices}>
                <Pressable accessibilityRole="button" accessibilityLabel="Choose PDF" onPress={() => void pickEvidencePdf()} disabled={busy} style={[styles.evidenceChoice, { borderColor: border }]}><DocumentPdfRegular width={22} height={22} primaryFill={accent} /><View style={styles.evidenceChoiceText}><Text style={[styles.label, { color: fg }]}>PDF</Text><Text style={[styles.copy, { color: muted }]}>Browse documents</Text></View></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Take photo with camera" onPress={() => void pickEvidenceImage('camera')} disabled={busy} style={[styles.evidenceChoice, { borderColor: border }]}><CameraRegular width={22} height={22} primaryFill={accent} /><View style={styles.evidenceChoiceText}><Text style={[styles.label, { color: fg }]}>Camera</Text><Text style={[styles.copy, { color: muted }]}>Take a photo</Text></View></Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Choose photo from gallery" onPress={() => void pickEvidenceImage('gallery')} disabled={busy} style={[styles.evidenceChoice, { borderColor: border }]}><ImageRegular width={22} height={22} primaryFill={accent} /><View style={styles.evidenceChoiceText}><Text style={[styles.label, { color: fg }]}>Gallery</Text><Text style={[styles.copy, { color: muted }]}>Choose a photo</Text></View></Pressable>
              </View>
              {evidenceFile ? <View style={[styles.attachmentPicker, { borderColor: border, backgroundColor: surface }]}><AttachRegular width={20} height={20} primaryFill={accent} /><View style={{ flex: 1 }}><Text style={[styles.label, { color: fg }]} numberOfLines={2}>{evidenceFile.name}</Text><Text style={[styles.copy, { color: muted }]}>{evidenceFile.size ? `${(evidenceFile.size / 1024).toFixed(0)} KB` : 'Ready to attach'}</Text></View></View> : null}
              <View style={styles.actions}>
                <FluentButton size="small" appearance="secondary" onPress={closeEvidence} disabled={busy}>Cancel</FluentButton>
                <FluentButton size="small" onPress={() => void attachEvidence()} loading={busy} disabled={!evidenceFile && !uploadedEvidenceDocumentId}>{editingEvidenceId ? 'Replace file' : 'Attach file'}</FluentButton>
              </View>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
      <Modal visible={previewImage !== null} transparent animationType="fade" onRequestClose={() => setPreviewImage(null)}>
        <View style={styles.sheetOverlay}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close evidence preview" onPress={() => setPreviewImage(null)} style={styles.sheetBackdrop} />
          <SafeAreaView edges={['bottom']} style={[styles.previewSheet, { backgroundColor: surface }]}>
            <FluentSheetHeader title={previewImage?.name ?? 'Evidence'} onClose={() => setPreviewImage(null)} />
            {previewImage ? <Image source={{ uri: previewImage.uri }} style={styles.previewImage} resizeMode="contain" accessibilityLabel={previewImage.name} /> : null}
          </SafeAreaView>
        </View>
      </Modal>
      <Modal visible={assignmentPickerOpen} transparent animationType="fade" onRequestClose={() => { setAssignmentPickerOpen(false); setLinkEntryId(null); setLinkReportId(null); }}>
        <View style={styles.sheetOverlay}><Pressable accessibilityRole="button" accessibilityLabel="Close related KPI selector" onPress={() => { setAssignmentPickerOpen(false); setLinkEntryId(null); setLinkReportId(null); }} style={styles.sheetBackdrop} /><SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: surface }]}><FluentSheetHeader title="Related KPI" onClose={() => { setAssignmentPickerOpen(false); setLinkEntryId(null); setLinkReportId(null); }} /><FluentInput accessibilityLabel="Search KPIs" placeholder="Search KPI or period" value={assignmentSearch} onChangeText={setAssignmentSearch} wrapperStyle={styles.sheetSearch} />
          <ScrollView keyboardShouldPersistTaps="handled"><Pressable accessibilityRole="button" accessibilityState={{ selected: !linkAssignmentId }} onPress={() => { if (linkEntryId && linkAssignmentId) setEditedMeasurement({ value: '', numerator: '', denominator: '' }); setLinkAssignmentId(''); if (!linkEntryId) setAssignmentPickerOpen(false); }} style={[styles.sheetRow, { borderBottomColor: border }]}><Text style={[styles.selectText, { color: fg }]}>No KPI</Text>{!linkAssignmentId ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable>{filteredAssignments.map((item) => <Pressable key={str(item.id)} accessibilityRole="button" accessibilityState={{ selected: linkAssignmentId === str(item.id) }} onPress={() => { if (linkEntryId && linkAssignmentId !== str(item.id)) setEditedMeasurement({ value: '', numerator: '', denominator: '' }); setLinkAssignmentId(str(item.id)); if (!linkEntryId) setAssignmentPickerOpen(false); }} style={[styles.sheetRow, { borderBottomColor: border }]}><View style={{ flex: 1 }}><Text style={[styles.selectText, { color: fg }]}>{str(item.name)}</Text><Text style={[styles.copy, { color: muted }]}>{str(item.periodLabel)}</Text></View>{linkAssignmentId === str(item.id) ? <CheckmarkRegular width={18} height={18} primaryFill={accent} /> : null}</Pressable>)}{assignmentsLoading ? <FluentActivityIndicator color={accent} /> : assignmentError ? <Text style={[styles.empty, { color: COLORS.error }]}>{assignmentError}</Text> : !filteredAssignments.length ? <Text style={[styles.empty, { color: muted }]}>No eligible KPIs match this search.</Text> : null}
            {linkEntryId && view === 'reports' && selectedAssignment?.activityAggregation === 'sum' ? <FluentInput label="KPI contribution" value={editedMeasurement.value} onChangeText={(value) => setEditedMeasurement({ ...editedMeasurement, value })} keyboardType="decimal-pad" style={inputStyle} /> : null}
            {linkEntryId && view === 'reports' && selectedAssignment?.activityAggregation === 'ratio' ? <View><FluentInput label="Completed count" value={editedMeasurement.numerator} onChangeText={(numerator) => setEditedMeasurement({ ...editedMeasurement, numerator })} keyboardType="decimal-pad" style={inputStyle} /><FluentInput label="Eligible count" value={editedMeasurement.denominator} onChangeText={(denominator) => setEditedMeasurement({ ...editedMeasurement, denominator })} keyboardType="decimal-pad" style={inputStyle} /></View> : null}
          </ScrollView>
          {linkEntryId ? <View style={[styles.sheetFooter, { borderTopColor: border }]}><FluentButton size="small" appearance="secondary" onPress={() => { setAssignmentPickerOpen(false); setLinkEntryId(null); setLinkReportId(null); }}>Cancel</FluentButton><FluentButton size="small" loading={busy || assignmentsLoading} onPress={() => { void saveLink().then((saved) => { if (saved) setAssignmentPickerOpen(false); }); }}>{view === 'reports' ? 'Save KPI details' : 'Save KPI link'}</FluentButton></View> : null}
        </SafeAreaView></View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 12 },
  sectionBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionTitleBlock: { flex: 1, minWidth: 0, gap: 3 },
  errorBox: { borderWidth: StyleSheet.hairlineWidth, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tabs: { flexDirection: 'row', paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth, gap: 20 },
  tab: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabText: { fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 8 },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 12, gap: 4 },
  listItemHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  copy: { fontSize: 12, lineHeight: 18 },
  rowActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 10 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingVertical: 8 },
  attachmentContent: { padding: 16, paddingBottom: 24, gap: 16 },
  attachmentPicker: { borderWidth: StyleSheet.hairlineWidth, minHeight: 60, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  evidenceChoices: { gap: 2 },
  evidenceChoice: { minHeight: 54, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  evidenceChoiceText: { flex: 1, gap: 1 },
  attachmentRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, gap: 2 },
  attachmentName: { fontSize: 13, fontWeight: '600' },
  attachmentActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 },
  previewSheet: { height: '75%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  previewImage: { flex: 1, width: '100%' },
  actionText: { fontSize: 13, fontWeight: '700' },
  form: { gap: 10 },
  heading: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600' },
  timeFields: { flexDirection: 'row', gap: 8 },
  timeField: { flex: 1, minWidth: 0 },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  multiline: { minHeight: 86, textAlignVertical: 'top' },
  summarySheet: { borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  summaryContent: { padding: 16, paddingBottom: 24, gap: 14 },
  historyHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 4 },
  emptyReport: { alignItems: 'center', gap: 6, paddingVertical: 16, paddingHorizontal: 12 },
  emptyTasks: { alignItems: 'center', gap: 8, paddingVertical: 36, paddingHorizontal: 20 },
  empty: { paddingVertical: 14, fontSize: 13, textAlign: 'center' },
  queueBox: { padding: 12, borderRadius: 8, gap: 8 },
  reportOverview: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 14, gap: 8 },
  reportHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reportStatus: { fontSize: 11, fontWeight: '700', textTransform: 'capitalize' },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 5 },
  entryHeading: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  entryLink: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  note: { fontSize: 11, lineHeight: 16 },
  noInputMargin: { marginBottom: 0 },
  field: { gap: 5 },
  selectControl: { minHeight: 44, borderWidth: 1, borderBottomWidth: 1.5, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectText: { flex: 1, fontSize: 14 },
  sheetOverlay: { flex: 1, justifyContent: 'flex-end' },
  sheetBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#00000066' },
  sheet: { maxHeight: '75%', minHeight: '35%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  activityFormSheet: { maxHeight: '88%', minHeight: '55%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' },
  activityFormContent: { padding: 16, paddingBottom: 24 },
  sheetSearch: { marginHorizontal: 16, marginTop: 12, marginBottom: 8 },
  sheetHint: { marginHorizontal: 16, marginBottom: 8 },
  sheetRow: { minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sheetFooter: { borderTopWidth: StyleSheet.hairlineWidth, padding: 12, flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
