import React from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ClipboardCheck } from 'lucide-react-native';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentSheetHeader } from '../components/ui/fluent-sheet-header';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentInput } from '../components/ui/fluent-input';
import { LoadingIndicator } from '../components/ui/loading-indicator';
import { useAuth } from '../hooks/useAuth';
import { useAppAccent } from '../hooks/useAppAccent';
import { useThemePreference } from '../hooks/useThemePreference';
import { useToast } from '../hooks/useToast';
import { api, normalizeList } from '../lib/api';
import { COLORS } from '../lib/config';
import { buildLeaveWorkflowSummary } from '../lib/leave-workflow';

type Row = Record<string, unknown>;
type Decision = 'approve' | 'reject' | 'return_for_correction';
const object = (value: unknown): Row => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : {};
const value = (row: Row, ...keys: string[]) => {
  for (const key of keys) if (typeof row[key] === 'string' || typeof row[key] === 'number') return String(row[key]);
  return '';
};
const readable = (raw: string) => raw.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
const date = (raw: string) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (!match) return raw || '—';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
};
const requestId = (row: Row) => value(row, 'sourceEntityId', 'source_entity_id');
const isLeaveApproval = (row: Row) =>
  value(row, 'sourceEntityType', 'source_entity_type').toUpperCase() === 'LEAVE_REQUEST' &&
  value(row, 'actionType', 'action_type').toUpperCase() === 'APPROVAL';
const isOpen = (row: Row) => ['OPEN', 'IN_PROGRESS', 'PENDING', 'TODO', 'ACTION_REQUIRED'].includes(value(row, 'status').toUpperCase());
const unwrap = (payload: unknown): Row => {
  const root = object(payload);
  const data = object(root.data ?? root.result ?? root);
  return Object.keys(object(data.leave_request ?? data.leaveRequest)).length ? object(data.leave_request ?? data.leaveRequest) : data;
};

export default function LeaveApprovalsScreen() {
  const auth = useAuth();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const toast = useToast();
  const queryClient = useQueryClient();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const [selected, setSelected] = React.useState<Row | null>(null);
  const [view, setView] = React.useState<'pending' | 'completed'>('pending');
  const [decision, setDecision] = React.useState<Decision | null>(null);
  const [comments, setComments] = React.useState('');
  const [signature, setSignature] = React.useState('');
  const [agreed, setAgreed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [openingDocument, setOpeningDocument] = React.useState<string | null>(null);
  const [previewImage, setPreviewImage] = React.useState<{ uri: string; name: string } | null>(null);

  const actionsQuery = useQuery({
    queryKey: ['mobileLeaveApprovals', auth.user?.id, auth.user?.companyId],
    queryFn: async () => {
      const rows: Row[] = [];
      for (let page = 1; ; page += 1) {
        const batch = await normalizeList(await api.listMyActionItems(page, 100));
        rows.push(...batch);
        if (batch.length < 100) break;
      }
      return rows.filter((row) => isLeaveApproval(row) && Boolean(requestId(row)));
    },
    enabled: auth.isAuthenticated,
    refetchOnMount: 'always',
  });
  const id = selected ? requestId(selected) : '';
  const detailQuery = useQuery({
    queryKey: ['mobileLeaveApprovalDetail', auth.user?.companyId, id],
    queryFn: async () => unwrap(await api.getLeaveRequestForApproval(id)),
    enabled: auth.isAuthenticated && Boolean(id),
  });
  const contextQuery = useQuery({
    queryKey: ['mobileLeaveReviewContext', auth.user?.companyId, id],
    queryFn: async () => unwrap(await api.getLeaveReviewContext(id)),
    enabled: auth.isAuthenticated && Boolean(id),
  });
  const details = detailQuery.data ?? {};
  const workflow = buildLeaveWorkflowSummary(details);
  const documents = Array.isArray(details.documents) ? details.documents.map(object) : [];
  const context = contextQuery.data ?? {};
  const approvals = actionsQuery.data ?? [];
  const pending = approvals.filter(isOpen);
  const completed = approvals.filter((row) => !isOpen(row));
  const visible = view === 'pending' ? pending : completed;
  const employee = object(selected?.subject_employee ?? details.employee);
  const leaveType = object(details.leave_type ?? details.leaveType);
  const requestContext = object(selected?.request_context);
  const employeeName = value(employee, 'name') || [value(employee, 'first_name'), value(employee, 'last_name')].filter(Boolean).join(' ') || 'Employee';
  const leaveName = value(leaveType, 'name') || value(details, 'leave_type_name', 'leaveTypeName') || value(selected ?? {}, 'title') || 'Leave request';
  const start = value(details, 'start_date', 'startDate') || value(requestContext, 'start_date');
  const end = value(details, 'end_date', 'endDate') || value(requestContext, 'end_date');
  const closeDecision = () => { if (busy) return; setDecision(null); setComments(''); setSignature(''); setAgreed(false); };
  const openDecision = (next: Decision) => { setSignature(auth.user?.fullName ?? ''); setDecision(next); };
  const openDocument = async (document: Row) => {
    const documentId = value(document, 'id', 'document_id');
    if (!id || !documentId || !FileSystem.cacheDirectory) return toast.error('This document is unavailable.');
    setOpeningDocument(documentId);
    try {
      const file = await api.downloadLeaveApprovalDocument(id, documentId);
      const name = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${FileSystem.cacheDirectory}leave-${id}-${documentId}-${name}`;
      await FileSystem.writeAsStringAsync(path, file.base64, { encoding: FileSystem.EncodingType.Base64 });
      if (file.mimeType.startsWith('image/')) setPreviewImage({ uri: path, name });
      else if (Platform.OS === 'android') await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: await FileSystem.getContentUriAsync(path), type: file.mimeType, flags: 1 });
      else await Sharing.shareAsync(path, { mimeType: file.mimeType });
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not open supporting document.'); }
    finally { setOpeningDocument(null); }
  };
  const submit = async () => {
    if (!decision || !id || busy) return;
    const signedName = signature.trim();
    if (signedName.length < 2) return toast.error('Enter your full name to sign this decision.');
    if (decision !== 'approve' && comments.trim().length < 3) return toast.error('Add a reason for this decision.');
    if (!agreed) return toast.error('Confirm that you reviewed the request before signing.');
    setBusy(true);
    try {
      await api.decideLeaveRequest(id, { action: decision, comments: comments.trim(), signature: { kind: 'TYPED', text: signedName } });
      await queryClient.invalidateQueries({ queryKey: ['mobileLeaveApprovals'] });
      await queryClient.invalidateQueries({ queryKey: ['mobileLeaveApprovalDetail', auth.user?.companyId, id] });
      toast.success(decision === 'approve' ? 'Leave request approved.' : decision === 'reject' ? 'Leave request rejected.' : 'Leave request returned for correction.');
      setSelected(null);
      setDecision(null);
      setComments('');
      setSignature('');
      setAgreed(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this decision.');
      void actionsQuery.refetch();
      void detailQuery.refetch();
    } finally { setBusy(false); }
  };

  return <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: background }}>
    <MobileTopBar auth={auth} title="Leave approvals" showBackButton />
    <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={actionsQuery.isRefetching} onRefresh={() => void actionsQuery.refetch()} tintColor={accent} />}>
      <View style={[styles.tabs, { borderBottomColor: border }]}><Pressable accessibilityRole="tab" accessibilityState={{ selected: view === 'pending' }} onPress={() => setView('pending')} style={[styles.tab, view === 'pending' && { borderBottomColor: accent }]}><Text style={[styles.tabText, { color: view === 'pending' ? accent : muted }]}>Pending {pending.length}</Text></Pressable><Pressable accessibilityRole="tab" accessibilityState={{ selected: view === 'completed' }} onPress={() => setView('completed')} style={[styles.tab, view === 'completed' && { borderBottomColor: accent }]}><Text style={[styles.tabText, { color: view === 'completed' ? accent : muted }]}>Completed {completed.length}</Text></Pressable></View>
      <Text style={[styles.pageIntro, { color: muted }]}>{view === 'pending' ? 'Requests assigned to you for review' : 'Your previous leave decisions'}</Text>
      {actionsQuery.isLoading ? <LoadingIndicator screen /> : null}
      {actionsQuery.isError ? <View style={styles.empty}><Text style={{ color: foreground }}>Could not load assigned leave requests.</Text><FluentButton size="small" appearance="secondary" onPress={() => void actionsQuery.refetch()}>Retry</FluentButton></View> : null}
      {!actionsQuery.isLoading && !actionsQuery.isError && !visible.length ? <View style={styles.empty}><ClipboardCheck size={28} color={accent} /><Text style={{ color: foreground }}>{view === 'pending' ? 'No leave requests need your decision.' : 'No completed leave reviews yet.'}</Text></View> : null}
      {visible.map((row) => {
        const subject = object(row.subject_employee);
        const period = object(row.request_context);
        const name = value(subject, 'name') || 'Employee';
        return <Pressable key={value(row, 'id') || requestId(row)} accessibilityRole="button" accessibilityLabel={`Review leave request for ${name}`} onPress={() => setSelected(row)} style={[styles.item, { borderBottomColor: border }]}>
          <View style={styles.itemCopy}><Text style={[styles.itemTitle, { color: foreground }]}>{name}</Text><Text style={[styles.body, { color: muted }]} numberOfLines={2}>{value(row, 'title') || 'Leave request'} · {date(value(period, 'start_date'))} – {date(value(period, 'end_date'))}</Text>{view === 'completed' ? <Text style={[styles.label, { color: muted }]}>{readable(value(row, 'status'))}</Text> : null}</View>
          <ChevronRight size={20} color={muted} />
        </Pressable>;
      })}
    </ScrollView>
    <Modal visible={Boolean(selected) && !decision && !previewImage} transparent animationType="slide" onRequestClose={() => { if (!busy) setSelected(null); }}>
      <View style={styles.overlay}><Pressable accessibilityRole="button" accessibilityLabel="Close leave review" onPress={() => { if (!busy) setSelected(null); }} style={styles.backdrop} />
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: surface }]}><FluentSheetHeader title="Review leave request" onClose={() => { if (!busy) setSelected(null); }} />
          <ScrollView contentContainerStyle={styles.sheetContent}>
            {detailQuery.isLoading ? <LoadingIndicator /> : null}
            {detailQuery.isError ? <View style={styles.empty}><Text style={{ color: COLORS.error }}>Request details could not be loaded. A decision is unavailable.</Text><FluentButton size="small" appearance="secondary" onPress={() => void detailQuery.refetch()}>Retry</FluentButton></View> : null}
            {!detailQuery.isLoading && !detailQuery.isError ? <>
              <Text style={[styles.title, { color: foreground }]}>{leaveName}</Text>
              <Text style={[styles.body, { color: muted }]}>{employeeName}{value(employee, 'employee_no') ? ` · ${value(employee, 'employee_no')}` : ''}</Text>
              <View style={[styles.facts, { borderColor: border }]}>
                <Fact label="Reference" text={value(details, 'leave_no') || `#${id}`} foreground={foreground} muted={muted} />
                <Fact label="Period" text={`${date(start)} – ${date(end)}`} foreground={foreground} muted={muted} />
                <Fact label="Days" text={value(details, 'total_days', 'days_requested', 'duration_days', 'number_of_days') || '—'} foreground={foreground} muted={muted} />
                <Fact label="Duration" text={readable(value(details, 'duration_type') || 'Full day')} foreground={foreground} muted={muted} />
                <Fact label="Status" text={readable(value(details, 'status') || 'Pending')} foreground={foreground} muted={muted} />
                <Fact label="Approval step" text={workflow.waitingLabel} foreground={foreground} muted={muted} />
                <Fact label="Reason" text={value(details, 'reason') || value(requestContext, 'reason') || 'No reason provided'} foreground={foreground} muted={muted} />
                <Fact label="Documents" text={String(documents.length)} foreground={foreground} muted={muted} />
              </View>
              {documents.length ? <View style={[styles.facts, { borderColor: border }]}><Text style={[styles.itemTitle, { color: foreground }]}>Supporting documents</Text>{documents.map((document, index) => <Pressable key={value(document, 'id') || index} accessibilityRole="button" accessibilityLabel={`Open ${value(document, 'file_name', 'filename', 'name', 'original_name') || `document ${index + 1}`}`} disabled={Boolean(openingDocument)} onPress={() => void openDocument(document)} style={styles.documentRow}><Text style={[styles.body, { color: accent, flex: 1 }]}>{value(document, 'file_name', 'filename', 'name', 'original_name') || `Document ${index + 1}`}</Text><Text style={[styles.label, { color: muted, width: 'auto' }]}>{openingDocument === value(document, 'id', 'document_id') ? 'Opening…' : 'Open'}</Text></Pressable>)}</View> : null}
              {contextQuery.isLoading ? <Text style={[styles.body, { color: muted }]}>Checking balance and team leave…</Text> : null}
              {contextQuery.isError ? <Pressable onPress={() => void contextQuery.refetch()}><Text style={[styles.body, { color: COLORS.error }]}>Review context is unavailable. Tap to retry before deciding.</Text></Pressable> : null}
              {!contextQuery.isLoading && !contextQuery.isError ? <View style={[styles.facts, { borderColor: border }]}>
                <Text style={[styles.itemTitle, { color: foreground }]}>Review context</Text>
                <Fact label="Balance at end" text={value(object(context.balance), 'available_by_period_end') || 'Not available'} foreground={foreground} muted={muted} />
                <Fact label="Overlapping team leave" text={Array.isArray(context.overlapping_team_leave) ? String(context.overlapping_team_leave.length) : 'Not available'} foreground={foreground} muted={muted} />
              </View> : null}
              {selected && isOpen(selected) && selected.is_actionable !== false && !contextQuery.isLoading && !contextQuery.isError ? <View style={styles.actions}><FluentButton size="small" appearance="secondary" onPress={() => openDecision('return_for_correction')}>Return</FluentButton><FluentButton size="small" appearance="secondary" onPress={() => openDecision('reject')}>Reject</FluentButton><FluentButton size="small" onPress={() => openDecision('approve')}>Approve</FluentButton></View> : null}
            </> : null}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
    <Modal visible={Boolean(previewImage)} transparent animationType="fade" onRequestClose={() => setPreviewImage(null)}><SafeAreaView style={styles.imageOverlay}><View style={styles.imageHeader}><Text style={{ color: '#FFFFFF', flex: 1 }} numberOfLines={1}>{previewImage?.name ?? 'Document'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close document preview" onPress={() => setPreviewImage(null)}><Text style={{ color: '#FFFFFF' }}>Close</Text></Pressable></View>{previewImage ? <Image source={{ uri: previewImage.uri }} resizeMode="contain" style={styles.previewImage} /> : null}</SafeAreaView></Modal>
    <Modal visible={Boolean(decision)} transparent animationType="slide" onRequestClose={closeDecision}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.overlay}><Pressable accessibilityRole="button" accessibilityLabel="Cancel leave decision" onPress={closeDecision} style={styles.backdrop} />
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: surface }]}><FluentSheetHeader title={decision === 'approve' ? 'Approve leave request' : decision === 'reject' ? 'Reject leave request' : 'Return for correction'} onClose={closeDecision} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
            <Text style={[styles.body, { color: muted }]}>Your remarks and typed signature are recorded with this decision.</Text>
            <FluentInput label={decision === 'approve' ? 'Remarks (optional)' : 'Reason'} value={comments} onChangeText={setComments} multiline />
            <FluentInput label="Your full name (signature)" value={signature} onChangeText={setSignature} autoCapitalize="words" />
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} onPress={() => setAgreed(!agreed)} style={styles.confirmRow}><View style={[styles.check, { borderColor: accent, backgroundColor: agreed ? accent : 'transparent' }]}>{agreed ? <Text style={{ color: 'white' }}>✓</Text> : null}</View><Text style={[styles.body, { color: foreground, flex: 1 }]}>I reviewed this request and agree to sign the decision.</Text></Pressable>
            <View style={styles.actions}><FluentButton size="small" appearance="secondary" onPress={closeDecision} disabled={busy}>Cancel</FluentButton><FluentButton size="small" onPress={() => void submit()} disabled={busy || !agreed || signature.trim().length < 2 || (decision !== 'approve' && comments.trim().length < 3)} loading={busy}>{`Sign and ${decision === 'approve' ? 'approve' : decision === 'reject' ? 'reject' : 'return'}`}</FluentButton></View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  </SafeAreaView>;
}

function Fact({ label, text, foreground, muted }: { label: string; text: string; foreground: string; muted: string }) {
  return <View style={styles.fact}><Text style={[styles.label, { color: muted }]}>{label}</Text><Text style={[styles.body, { color: foreground, flex: 1 }]}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  content: { paddingBottom: 30 }, pageIntro: { paddingHorizontal: 18, paddingVertical: 12, fontSize: 12 }, tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 18, gap: 20 }, tab: { minHeight: 46, paddingHorizontal: 3, borderBottomWidth: 2, borderBottomColor: 'transparent', justifyContent: 'center' }, tabText: { fontSize: 13, fontWeight: '700' },
  item: { minHeight: 72, paddingHorizontal: 18, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemCopy: { flex: 1, gap: 4 }, itemTitle: { fontSize: 15, fontWeight: '700' }, body: { fontSize: 13, lineHeight: 20 }, title: { fontSize: 18, fontWeight: '700' }, label: { fontSize: 12, width: 106 },
  empty: { alignItems: 'center', gap: 12, padding: 30 }, overlay: { flex: 1, justifyContent: 'flex-end' }, backdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#00000066' }, sheet: { maxHeight: '86%', borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: 'hidden' }, sheetContent: { padding: 18, paddingBottom: 30, gap: 14 },
  facts: { borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 12 }, fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }, confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }, check: { width: 22, height: 22, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  documentRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }, imageOverlay: { flex: 1, backgroundColor: '#111111' }, imageHeader: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18 }, previewImage: { flex: 1, width: '100%' },
});
