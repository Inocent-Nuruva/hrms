import React from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MobileTopBar } from '../components/layout/MobileTopBar';
import { FluentText as Text } from '../components/ui/fluent-text';
import { FluentButton } from '../components/ui/fluent-button';
import { FluentInput } from '../components/ui/fluent-input';
import { useAuth } from '../hooks/useAuth';
import { useThemePreference } from '../hooks/useThemePreference';
import { api } from '../lib/api';
import { COLORS, organizationWebUrl } from '../lib/config';

function monthToDate() {
  const date = new Date();
  const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  return { from: `${month}-01`, to: `${month}-${String(date.getDate()).padStart(2, '0')}` };
}

function WorkforceAdministration({ id, enabled, onSaved, viewerKey }: {
  id: number;
  enabled: boolean;
  onSaved: () => Promise<unknown>;
  viewerKey: readonly (number | string | undefined)[];
}) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const profile = useQuery({
    queryKey: ['organization-workforce-admin', ...viewerKey, id],
    queryFn: () => api.organizationWorkforceSettings(id),
    enabled: open && enabled,
    staleTime: 0,
    gcTime: 0,
  });
  const current = profile.data;
  async function save() {
    if (!current || !enabled || saving || reason.trim().length < 3) return;
    setSaving(true);
    setMessage('');
    try {
      const updated = await api.updateOrganizationWorkforce(id, {
        version: current.version, enabled: !current.workforce_reporting_enabled, reason: reason.trim(),
      });
      setReason('');
      await Promise.all([profile.refetch(), onSaved()]);
      setMessage(updated.workforce_reporting_enabled ? 'Workforce reporting enabled.' : 'Workforce reporting paused.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Workforce reporting could not be saved.');
    } finally {
      setSaving(false);
    }
  }
  return <View style={styles.admin}>
    <FluentButton appearance="outline" onPress={() => setOpen(!open)}>{open ? 'Hide workforce settings' : 'Manage workforce reporting'}</FluentButton>
    {open && profile.isPending && <Text>Loading reporting settings…</Text>}
    {open && profile.isError && <Text accessibilityRole="alert">Reporting settings are unavailable for this appointment.</Text>}
    {open && current && !profile.isError && <>
      <Text>{current.workforce_reporting_enabled ? 'Workforce reporting is enabled.' : 'Workforce reporting is paused.'}</Text>
      <FluentInput label="Approval reference or reason" value={reason} onChangeText={setReason} maxLength={250} />
      <FluentButton appearance="outline" disabled={saving || profile.isFetching || reason.trim().length < 3 || (!current.workforce_reporting_enabled && current.status !== 'active')}
        onPress={() => void save()}>{current.workforce_reporting_enabled ? 'Pause workforce reporting' : 'Enable workforce reporting'}</FluentButton>
      <FluentButton appearance="subtle" disabled={saving} onPress={() => void profile.refetch()}>Reload current settings</FluentButton>
    </>}
    {open && !!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
  </View>;
}

export default function CompanyWorkspaceScreen() {
  const auth = useAuth();
  const router = useRouter();
  const { isDark } = useThemePreference();
  const [selectedOrganization, selectOrganization] = React.useState<number>();
  const [period] = React.useState(monthToDate);
  const [switchError, setSwitchError] = React.useState('');
  const key = [auth.user?.id, auth.user?.companyId];
  const enabled = auth.isAuthenticated && !auth.isSwitchingCompany;
  const choices = useQuery({ queryKey: ['company-choices', ...key], queryFn: api.listCompanies, enabled, staleTime: 0 });
  const organizations = useQuery({ queryKey: ['organizations', ...key], queryFn: api.listOrganizations, enabled, staleTime: 0 });
  const organization = organizations.isError ? undefined : organizations.data?.find(({ id }) => id === selectedOrganization);
  const directory = useQuery({
    queryKey: ['organization-companies', ...key, organization?.id],
    queryFn: () => api.listOrganizationCompanies(organization!.id), enabled: enabled && !!organization,
  });
  const workforce = useQuery({
    queryKey: ['organization-workforce', ...key, organization?.id, period],
    queryFn: () => api.workforceReport(organization!.id, period.from, period.to),
    enabled: enabled && !!organization?.canViewWorkforceReport,
  });
  const color = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const panel = isDark ? COLORS.surfaceDark : COLORS.surface;

  if (auth.isLoading) return null;
  if (!auth.isAuthenticated) return <Redirect href="/login" />;

  async function enter(companyId: number) {
    setSwitchError('');
    try {
      await auth.switchCompany(companyId);
      router.dismissTo('/(tabs)');
    } catch (error) {
      setSwitchError(error instanceof Error ? error.message : 'Could not open this company.');
      await Promise.all([choices.refetch(), organizations.refetch()]);
    }
  }

  async function openWeb(id: number, page: 'central-hr' | 'manage' | 'portfolio') {
    const url = organizationWebUrl(id, page);
    if (!url) return;
    setSwitchError('');
    try {
      await Linking.openURL(url);
    } catch {
      setSwitchError('The HRMS web workspace could not be opened.');
    }
  }

  function companyRow(id: number, name: string, canEnter: boolean) {
    const active = id === auth.user?.companyId;
    return <View key={id} style={styles.row}>
      <Text style={[styles.rowName, { color }]}>{name}</Text>
      {active ? <Text style={{ color: muted }}>Active company</Text> : canEnter ?
        <FluentButton size="small" appearance="outline" disabled={auth.isSwitchingCompany} onPress={() => void enter(id)}>Switch company</FluentButton> :
        <Text style={{ color: muted }}>Directory access</Text>}
    </View>;
  }

  return <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: isDark ? COLORS.backgroundDark : COLORS.background }}>
    <MobileTopBar auth={auth} title="Company and organization" showBackButton onBackPress={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content}>
      {!!switchError && <Text accessibilityRole="alert" style={{ color: COLORS.error }}>{switchError}</Text>}
      <View style={[styles.panel, { backgroundColor: panel }]}>
        <Text accessibilityRole="header" style={[styles.heading, { color }]}>My companies</Text>
        {choices.isPending ? <Text style={{ color: muted }}>Loading companies…</Text> : choices.isError ?
          <FluentButton appearance="outline" onPress={() => void choices.refetch()}>Retry companies</FluentButton> :
          choices.data?.length ? choices.data.map(({ id, name }) => companyRow(id, name, true)) :
          <Text style={{ color: muted }}>No companies are available.</Text>}
      </View>
      <View style={[styles.panel, { backgroundColor: panel }]}>
        <Text accessibilityRole="header" style={[styles.heading, { color }]}>Organizations</Text>
        {organizations.isPending ? <Text style={{ color: muted }}>Loading organizations…</Text> : organizations.isError ?
          <FluentButton appearance="outline" onPress={() => void organizations.refetch()}>Retry organizations</FluentButton> :
          organizations.data?.length ? organizations.data.map(({ id, name }) => <Pressable key={id} accessibilityRole="button"
            accessibilityState={{ expanded: id === organization?.id }} style={styles.row}
            onPress={() => selectOrganization(id === organization?.id ? undefined : id)}>
            <Text style={[styles.rowName, { color }]}>{name}</Text>
            <Text style={{ color: muted }}>{id === organization?.id ? 'Hide overview' : 'View overview'}</Text>
          </Pressable>) : <Text style={{ color: muted }}>No organization appointments are available.</Text>}
      </View>
      {organization && <View style={[styles.panel, { backgroundColor: panel }]}>
        <Text accessibilityRole="header" style={[styles.heading, { color }]}>{organization.name}</Text>
        {organization.canManageAppointments && <WorkforceAdministration
          key={`${auth.user?.id}:${auth.user?.companyId}:${organization.id}`}
          id={organization.id} enabled={enabled} viewerKey={key} onSaved={() => organizations.refetch()} />}
        {organizationWebUrl(organization.id, 'central-hr') && (organization.canUseCentralHr || organization.canManageAppointments) && <View style={styles.admin}>
          <Text style={{ color: muted }}>Open the full workspace in your browser and sign in with your authorized account.</Text>
          {organization.canUseCentralHr && <>
            <FluentButton appearance="outline" onPress={() => void openWeb(organization.id, 'central-hr')}>Open Central HR</FluentButton>
            <FluentButton appearance="outline" onPress={() => void openWeb(organization.id, 'portfolio')}>Open group reporting and imports</FluentButton>
          </>}
          {organization.canManageAppointments && <FluentButton appearance="outline" onPress={() => void openWeb(organization.id, 'manage')}>Open organization administration</FluentButton>}
        </View>}
        {directory.isPending ? <Text style={{ color: muted }}>Loading company directory…</Text> : directory.isError ?
          <Text accessibilityRole="alert" style={{ color: COLORS.error }}>The company directory is unavailable. Refresh your organization access.</Text> :
          directory.data?.map(({ id, name, canEnter }) => companyRow(id, name, canEnter))}
        {organization.canViewWorkforceReport && <>
          <Text accessibilityRole="header" style={[styles.heading, { color }]}>Workforce overview</Text>
          {workforce.isPending ? <Text style={{ color: muted }}>Loading workforce totals…</Text> : workforce.isError ?
            <Text accessibilityRole="alert" style={{ color: COLORS.error }}>Workforce reporting is unavailable for your current access.</Text> : workforce.data && <>
              <Text style={{ color: muted }}>{workforce.data.period.from} to {workforce.data.period.to}</Text>
              <Text style={{ color }}>{workforce.data.totals.closingHeadcount} employees · {workforce.data.totals.joiners} joined · {workforce.data.totals.completedExits} exited</Text>
              {workforce.data.rows.map((row) => <View key={row.id} style={styles.row}>
                <Text style={[styles.rowName, { color }]}>{row.name}</Text>
                <Text style={{ color: muted }}>{row.closingHeadcount} employees</Text>
              </View>)}
            </>}
        </>}
        <FluentButton size="small" appearance="outline" onPress={() => {
          void organizations.refetch();
          void directory.refetch();
          if (organization.canViewWorkforceReport) void workforce.refetch();
        }}>Refresh overview</FluentButton>
      </View>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  admin: { gap: 8 },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  panel: { padding: 16, borderRadius: 12, gap: 10 },
  heading: { fontWeight: '700', fontSize: 17 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowName: { flex: 1, fontWeight: '600' },
});
