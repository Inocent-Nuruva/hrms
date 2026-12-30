import { showFluentDialog } from '../components/ui/fluent-dialog';
import React from "react";
import {
  Image,
  Modal,
  NativeModules,
  PermissionsAndroid,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  View,
  type TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { Download, FileText, ChevronRight, Wallet, Building2, SlidersHorizontal } from "lucide-react-native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import { CopyRegular } from "../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-3";
import { ShareRegular } from "../../node_modules/@fluentui/react-native-icons/lib/icons/chunk-8";
import { MobileTopBar } from "../components/layout/MobileTopBar";
import { FluentText as Text } from "../components/ui/fluent-text";
import { FluentButton } from "../components/ui/fluent-button";
import { LoadingIndicator } from "../components/ui/loading-indicator";
import { FluentInput } from "../components/ui/fluent-input";
import { FluentDateField } from "../components/ui/fluent-date-field";
import { FluentSystemIcon } from "../components/ui/fluent-system-icon";
import { useAuth } from "../hooks/useAuth";
import { useThemePreference } from "../hooks/useThemePreference";
import { useAppAccent, useAppAccentForeground } from "../hooks/useAppAccent";
import { useToast } from "../hooks/useToast";
import { api } from "../lib/api";
import { COLORS } from "../lib/config";
import { API_BASE_URL } from "../lib/config";

type PayrollRecord = Record<string, unknown>;
type PaymentStatus = 'PAID' | 'PENDING' | 'FAILED';
type PayslipFilters = { year: string; month: number | null; from: string; to: string; paymentStatus: PaymentStatus | null };
const EMPTY_PAYSLIP_FILTERS: PayslipFilters = { year: '', month: null, from: '', to: '', paymentStatus: null };
const PAYMENT_STATUSES: PaymentStatus[] = ['PAID', 'PENDING', 'FAILED'];
const MONTHS = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(2020, index, 1)));
const CATEGORY_LABELS: Record<string, string> = {
  BASIC: 'Basic salary', ALLOWANCE: 'Allowances', BONUS: 'Bonuses & incentives', OVERTIME: 'Overtime',
  ARREARS: 'Arrears', ADJUSTMENT: 'Adjustments', OTHER_EARNING: 'Other earnings',
  NON_CASH_BENEFIT: 'Benefits in kind', PAYE: 'PAYE', PENSION: 'Pension',
  HEALTH_INSURANCE: 'Health insurance', OTHER_STATUTORY: 'Other statutory deductions',
  LOAN: 'Loans', SALARY_ADVANCE: 'Salary advances', OTHER_DEDUCTION: 'Other deductions',
  EMPLOYER_CONTRIBUTION: 'Employer contributions',
};

function asRecord(value: unknown): PayrollRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as PayrollRecord)
    : {};
}

function textValue(record: PayrollRecord, keys: string[], fallback = "—") {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value))
      return String(value);
  }
  return fallback;
}

function money(value: unknown, currency: string) {
  if (value === null || value === undefined || value === "") return "—";
  const raw = String(value);
  const match = raw.match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return "—";
  const whole = BigInt(match[2]);
  const fraction = (match[3] ?? '').padEnd(2, '0');
  const formattedWhole = whole <= BigInt(Number.MAX_SAFE_INTEGER)
    ? new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(whole))
    : whole.toString();
  return `${currency} ${match[1] && (whole !== 0n || fraction !== '00') ? '-' : ''}${formattedWhole}.${fraction}`;
}

function sumMoneyValues(values: unknown[]) {
  let cents = 0n;
  for (const value of values) {
    const match = String(value ?? '').match(/^(-?)(\d+)(?:\.(\d{1,2}))?$/);
    if (!match) continue;
    const amount = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
    cents += match[1] ? -amount : amount;
  }
  const absolute = cents < 0n ? -cents : cents;
  return `${cents < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}

function periodLabel(value: unknown) {
  const period = typeof value === 'string' ? value : '';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return period || 'Payroll period';
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${period}-01T00:00:00Z`));
}

function dateLabel(value: unknown) {
  const raw = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return '—';
  return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${raw}T00:00:00Z`));
}

function displayPayslip(value: PayrollRecord): PayrollRecord {
  const lines = Array.isArray(value.lines) ? value.lines.map(asRecord) : [];
  const earnings = lines.filter((line) => ['BASIC', 'ALLOWANCE', 'BONUS', 'OVERTIME', 'ARREARS', 'ADJUSTMENT', 'OTHER_EARNING'].includes(String(line.category)));
  const deductions = lines.filter((line) => !['BASIC', 'ALLOWANCE', 'BONUS', 'OVERTIME', 'ARREARS', 'ADJUSTMENT', 'OTHER_EARNING', 'EMPLOYER_CONTRIBUTION', 'NON_CASH_BENEFIT'].includes(String(line.category)));
  const tax = sumMoneyValues(deductions.filter((line) => line.category === 'PAYE').map((line) => line.amount));
  return {
    ...value,
    payroll_period: { name: periodLabel(value.period) },
    payslip_no: value.reference,
    status: value.paymentStatus,
    basic_pay: value.basicSalary,
    gross_pay: value.grossSalary,
    net_pay: value.netSalary,
    total_deductions: value.totalDeductions,
    tax_amount: tax,
    earnings: earnings.map((line) => ({ ...line, name: line.label })),
    deductions: deductions.map((line) => ({ ...line, name: line.label })),
    issued_at: value.publishedAt,
  };
}

function maskedAccountNumber(value: unknown) {
  const digits = String(value ?? "").trim();
  return digits ? `•••• ${digits.slice(-4)}` : "—";
}

function bankLogoUri(value: string) {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return value;
  return `${API_BASE_URL.replace(/\/$/, "")}/${value.replace(/^\//, "")}`;
}

function BankLogo({ uri, color }: { uri: string | null; color: string }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [uri]);
  return uri && !failed
    ? <Image alt="Bank logo" source={{ uri }} style={styles.bankLogo} resizeMode="contain" onError={() => setFailed(true)} />
    : <View style={styles.bankLogo}><Building2 size={18} color={color} /></View>;
}

const bankFields = [
  ["bank_name", "Bank name"],
  ["account_name", "Account name"],
  ["account_number", "Account number"],
  ["branch_name", "Branch"],
  ["account_currency", "Currency"],
  ["swift_code", "SWIFT code"],
] as const;

type BankForm = Record<(typeof bankFields)[number][0], string>;

function bankFormFrom(record: PayrollRecord): BankForm {
  return {
    bank_name: textValue(record, ["bank_name"], ""),
    account_name: textValue(record, ["account_name"], ""),
    account_number: textValue(record, ["account_number"], ""),
    branch_name: textValue(record, ["branch_name"], ""),
    account_currency: textValue(record, ["account_currency"], "TZS"),
    swift_code: textValue(record, ["swift_code"], ""),
  };
}

function PayrollScreen() {
  const auth = useAuth();
  const { isDark } = useThemePreference();
  const accent = useAppAccent();
  const accentForeground = useAppAccentForeground();
  const toast = useToast();
  const background = isDark ? COLORS.backgroundDark : COLORS.background;
  const surface = isDark ? COLORS.surfaceDark : COLORS.surface;
  const foreground = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const muted = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const border = isDark ? COLORS.outlineDark : COLORS.outline;
  const [fileActionId, setFileActionId] = React.useState<string | null>(null);
  const [payslipPage, setPayslipPage] = React.useState(1);
  const [payslipSearch, setPayslipSearch] = React.useState('');
  const [appliedSearch, setAppliedSearch] = React.useState('');
  const [payslipFilters, setPayslipFilters] = React.useState<PayslipFilters>(EMPTY_PAYSLIP_FILTERS);
  const [draftFilters, setDraftFilters] = React.useState<PayslipFilters>(EMPTY_PAYSLIP_FILTERS);
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [filterError, setFilterError] = React.useState('');
  const [historyYear, setHistoryYear] = React.useState(new Date().getFullYear());
  const [historyYearDraft, setHistoryYearDraft] = React.useState(String(new Date().getFullYear()));
  const [historyYearError, setHistoryYearError] = React.useState('');
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [selectedPayslip, setSelectedPayslip] = React.useState<PayrollRecord | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [bankFormOpen, setBankFormOpen] = React.useState(false);
  const [selectedBankAccount, setSelectedBankAccount] = React.useState<PayrollRecord | null>(null);
  const [bankSaving, setBankSaving] = React.useState(false);
  const [bankForm, setBankForm] = React.useState<BankForm>(() => bankFormFrom({}));
  const [originalBankForm, setOriginalBankForm] = React.useState<BankForm>(() => bankFormFrom({}));
  const [bankAccountId, setBankAccountId] = React.useState<string | null>(null);
  const [bankPickerOpen, setBankPickerOpen] = React.useState(false);
  const [bankSearch, setBankSearch] = React.useState("");
  const [manualBankName, setManualBankName] = React.useState(false);
  const bankInputRefs = React.useRef<Record<string, TextInput | null>>({});
  const focusBankField = (key: string) => bankInputRefs.current[key]?.focus();

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setPayslipPage(1);
      setAppliedSearch(payslipSearch.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [payslipSearch]);

  const payslipQueryParams = {
    year: payslipFilters.year ? Number(payslipFilters.year) : undefined,
    month: payslipFilters.month ?? undefined,
    from: payslipFilters.from || undefined,
    to: payslipFilters.to || undefined,
    payment_status: payslipFilters.paymentStatus ?? undefined,
    search: appliedSearch || undefined,
  };
  const payslipsQuery = useQuery({
    queryKey: ["myPayrollPayslips", auth.user?.companyId, auth.user?.id, payslipPage, payslipFilters, appliedSearch],
    queryFn: () => api.listMyPayslips(payslipPage, 20, payslipQueryParams),
    enabled: auth.isAuthenticated,
  });
  const overviewQuery = useQuery({
    queryKey: ["myFinanceOverview", auth.user?.companyId, auth.user?.id],
    queryFn: () => api.getMyFinanceOverview(),
    enabled: auth.isAuthenticated,
  });
  const latestQuery = useQuery({
    queryKey: ['myPayrollLatestPayslip', auth.user?.companyId, auth.user?.id],
    queryFn: () => api.listMyPayslips(1, 1),
    enabled: auth.isAuthenticated && overviewQuery.isSuccess && !asRecord(overviewQuery.data).payslip,
  });
  const historyQuery = useQuery({
    queryKey: ["myFinanceHistory", auth.user?.companyId, auth.user?.id, historyYear],
    queryFn: () => api.getMyFinanceHistory(historyYear),
    enabled: auth.isAuthenticated && historyOpen,
  });
  const banksQuery = useQuery({ queryKey: ["companyBankDirectory"], queryFn: () => api.listCompanyBanks(), enabled: auth.isAuthenticated });
  const banks = (banksQuery.data ?? []).map((row) => ({ name: textValue(row, ["name"], ""), logoUrl: textValue(row, ["logo_url", "logoUrl"], "") })).filter((bank) => bank.name).sort((a, b) => a.name.localeCompare(b.name));
  const filteredBanks = banks.filter((bank) => bank.name.toLowerCase().includes(bankSearch.trim().toLowerCase())).slice(0, 8);
  const selectedBankLogo = bankLogoUri(banks.find((bank) => bank.name.toLowerCase() === bankForm.bank_name.trim().toLowerCase())?.logoUrl ?? "");
  const payslips = (payslipsQuery.data?.items ?? []).map(asRecord).map(displayPayslip);
  const payslipTotal = payslipsQuery.data?.total ?? 0;
  const overview = asRecord(overviewQuery.data);
  const estimate = asRecord(overview.estimate);
  const history = asRecord(historyQuery.data);
  const annualStatements = Array.isArray(history.statements) ? history.statements.map(asRecord) : [];
  const annualTotals = Array.isArray(history.totals) ? history.totals.map(asRecord) : null;
  const total = annualTotals?.length === 1 ? annualTotals[0] : null;
  const salaryAdjustments = Array.isArray(history.adjustments) ? history.adjustments.map(asRecord) : [];
  const annualCurrencies = new Set(annualStatements.map((row) => textValue(row, ['currency'], '')));
  const hasYearToDate = annualTotals ? Boolean(total) : annualStatements.length > 0 && annualCurrencies.size === 1;
  const ytd = total ? {gross_pay:total.gross,deductions:total.deductions,net_pay:total.net} : {
    gross_pay: sumMoneyValues(annualStatements.map((row) => row.grossSalary)),
    deductions: sumMoneyValues(annualStatements.map((row) => row.totalDeductions)),
    net_pay: sumMoneyValues(annualStatements.map((row) => row.netSalary)),
  };
  const historyByCurrency = new Map<string, PayrollRecord[]>();
  for (const statement of annualStatements) {
    const statementCurrency = textValue(statement, ['currency'], '');
    if (!statementCurrency) continue;
    historyByCurrency.set(statementCurrency, [...(historyByCurrency.get(statementCurrency) ?? []), statement]);
  }
  const employeeBankAccounts = Array.isArray(asRecord(auth.employee).bank_accounts)
    ? (asRecord(auth.employee).bank_accounts as unknown[]).map(asRecord)
    : [];
  const listedPrimaryBank = employeeBankAccounts.find((account) => account.is_primary === true) ?? employeeBankAccounts[0];
  const bank = asRecord(listedPrimaryBank);
  const currentBankName = textValue(bank, ["bank_name"], "");
  const currentBankLogo = bankLogoUri(banks.find((entry) => entry.name.toLowerCase() === currentBankName.toLowerCase())?.logoUrl ?? "");
  const latestFromList = latestQuery.data?.items?.[0];
  const hasLatest = Boolean(overview.payslip || latestFromList);
  const latest = displayPayslip(asRecord(overview.payslip ?? latestFromList));
  const currency = textValue(latest, ["currency"], textValue(estimate, ["currency"], "TZS"));
  const detailCurrency = textValue(asRecord(selectedPayslip), ["currency"], currency);
  const activeFilterCount = [payslipFilters.year, payslipFilters.month, payslipFilters.from, payslipFilters.to, payslipFilters.paymentStatus].filter(Boolean).length;

  const applyPayslipFilters = () => {
    if (draftFilters.year && (!/^\d{4}$/.test(draftFilters.year) || Number(draftFilters.year) < 1900 || Number(draftFilters.year) > 2199)) {
      setFilterError('Enter a payroll year from 1900 to 2199.');
      return;
    }
    if (draftFilters.from && draftFilters.to && draftFilters.from > draftFilters.to) {
      setFilterError('The end date must be on or after the start date.');
      return;
    }
    setPayslipFilters(draftFilters);
    setPayslipPage(1);
    setFilterError('');
    setFiltersOpen(false);
  };

  const applyHistoryYear = () => {
    if (!/^\d{4}$/.test(historyYearDraft) || Number(historyYearDraft) < 1900 || Number(historyYearDraft) > 2199) {
      setHistoryYearError('Enter a year from 1900 to 2199.');
      return;
    }
    setHistoryYear(Number(historyYearDraft));
    setHistoryYearError('');
  };

  const openBankForm = (account?: PayrollRecord) => {
    const selected = account ?? {};
    setBankAccountId(textValue(selected, ["id"], "") || null);
    const nextForm = bankFormFrom(selected);
    setBankForm(nextForm);
    setOriginalBankForm(nextForm);
    setBankSearch("");
    setManualBankName(false);
    setBankPickerOpen(false);
    setBankFormOpen(true);
  };

  const copyAccountNumber = async (account: PayrollRecord) => {
    const number = textValue(account, ["account_number", "accountNumber"], "");
    if (!number) return;
    await Clipboard.setStringAsync(number);
    toast.success("Account number copied.");
  };

  const shareAccountDetails = async (account: PayrollRecord) => {
    const details = bankFields.map(([key, label]) =>
      `${label}: ${textValue(account, [key], key === "account_number" ? textValue(account, ["account_number_masked"]) : "—")}`
    ).join("\n");
    try {
      await Share.share({ title: "Payment account details", message: `Payment account details\n\n${details}` });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not share account details.");
    }
  };

  const saveBankForm = async () => {
    if (!bankAccountId && !bankForm.account_number.trim()) {
      showFluentDialog("Account number required", "Enter the full account number for HR to review.");
      return;
    }
    setBankSaving(true);
    try {
      const data = Object.fromEntries(
        Object.entries(bankForm)
          .filter(([key, value]) => value.trim() && (!bankAccountId || value.trim() !== originalBankForm[key as keyof BankForm].trim()))
          .map(([key, value]) => [key, value.trim()]),
      );
      if (!Object.keys(data).length) {
        showFluentDialog("No changes", "Update a field before sending a request to HR.");
        return;
      }
      const result = await api.requestMyBankAccountChange(data, bankAccountId ?? undefined);
      setBankFormOpen(false);
      await auth.refreshProfile();
      await overviewQuery.refetch();
      showFluentDialog(
        "Bank account change sent",
        String(result.status ?? asRecord(result.data).status).toUpperCase() === "PENDING_HR"
          ? "HR will review your bank account change before it takes effect."
          : "Your bank account change was saved.",
      );
    } catch (error) {
      showFluentDialog("Could not send change", error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBankSaving(false);
    }
  };

  const openPayslip = async (row: PayrollRecord) => {
    setSelectedPayslip(row);
    const id = textValue(row, ["id"], "");
    if (!id) return;
    setDetailLoading(true);
    try {
      const detail = await api.getMyPayslip(id);
      if (detail) setSelectedPayslip(displayPayslip(detail));
    } catch (error) {
      showFluentDialog("Payslip details", error instanceof Error ? error.message : "Details are unavailable.");
    } finally {
      setDetailLoading(false);
    }
  };

  const sharePayslip = async (row: PayrollRecord) => {
    const id = textValue(row, ["id"], "");
    if (!id || !FileSystem.cacheDirectory) return;
    setFileActionId(id);
    try {
      if (!(await Sharing.isAvailableAsync())) {
        showFluentDialog("Sharing unavailable", "This device cannot share files right now.");
        return;
      }
      const file = await api.downloadMyPayslip(id);
      const safeFilename = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      const destination = `${FileSystem.cacheDirectory}${safeFilename}`;
      await FileSystem.writeAsStringAsync(destination, file.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      await Sharing.shareAsync(destination, {
        mimeType: "application/pdf",
        dialogTitle: "Share payslip",
        UTI: "com.adobe.pdf",
      });
    } catch (error) {
      showFluentDialog(
        "Could not share payslip",
        error instanceof Error
          ? error.message
          : "Please try again.",
      );
    } finally {
      setFileActionId(null);
    }
  };

  const downloadPayslip = async (row: PayrollRecord) => {
    const id = textValue(row, ["id"], "");
    if (!id) return;
    setFileActionId(id);
    let temporaryFile: string | null = null;
    try {
      if (Platform.OS !== "android" || !FileSystem.cacheDirectory) {
        throw new Error("Direct downloads are unavailable on this device.");
      }
      if (Number(Platform.Version) < 29) {
        const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
        if (permission !== PermissionsAndroid.RESULTS.GRANTED) return;
      }
      const file = await api.downloadMyPayslip(id);
      const safeFilename = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      temporaryFile = `${FileSystem.cacheDirectory}download-${safeFilename}`;
      await FileSystem.writeAsStringAsync(temporaryFile, file.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const saver = NativeModules.PayslipDownloads as
        | { savePdf: (sourceUri: string, filename: string, ownerKey: string) => Promise<string> }
        | undefined;
      if (!saver) throw new Error("The Downloads service is unavailable.");
      const ownerKey = auth.user ? `${auth.user.companyId ?? ''}:${auth.user.id}` : '';
      await saver.savePdf(temporaryFile, safeFilename, ownerKey);
      toast.success("Payslip saved to Downloads/HRMS.");
    } catch (error) {
      showFluentDialog(
        "Could not download payslip",
        error instanceof Error ? error.message : "Please try again.",
      );
    } finally {
      if (temporaryFile) {
        await FileSystem.deleteAsync(temporaryFile, { idempotent: true }).catch(() => {});
      }
      setFileActionId(null);
    }
  };

  return (
    <SafeAreaView edges={["bottom"]} style={[styles.safeArea, { backgroundColor: background }]}>
      <MobileTopBar auth={auth} title="My payroll" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={payslipsQuery.isRefetching || overviewQuery.isRefetching || historyQuery.isRefetching}
            onRefresh={() =>
              void Promise.all([
                payslipsQuery.refetch(),
                overviewQuery.refetch(),
                historyQuery.refetch(),
              ])
            }
            tintColor={accent}
          />
        }
      >
        {overviewQuery.isError || payslipsQuery.isError ? (
          <View style={[styles.errorCard, { borderColor: border }]}>
            <Text style={[styles.body, { color: foreground }]}>
              Payroll information could not be loaded.
            </Text>
            <Text style={[styles.subtitle, { color: muted }]}>
              Pull down to retry. If the problem continues, contact HR.
            </Text>
          </View>
        ) : null}

        {Object.keys(estimate).length > 0 && hasLatest ? <View style={[styles.noPayHero, { backgroundColor: surface, borderColor: border, borderWidth: StyleSheet.hairlineWidth }]}>
          <Text style={[styles.cardTitle, { color: foreground }]}>Current salary estimate · {periodLabel(estimate.period)}</Text>
          <Text style={[styles.summaryLabel, { color: muted }]}>{estimate.netSalary == null ? 'Basic salary' : 'Estimated net pay'}</Text>
          <Text style={[styles.summaryValue, { color: foreground }]}>{money(estimate.netSalary ?? estimate.basicSalary, textValue(estimate, ['currency'], currency))}</Text>
          <Text style={[styles.subtitle, { color: muted }]}>Final amounts appear after this period is published.</Text>
        </View> : null}

        {hasLatest ? (
          <View style={[styles.heroCard, { backgroundColor: accent }]}>
            <View style={styles.heroTop}><Text style={[styles.heroPeriod, { color: accentForeground }]}>{textValue(asRecord(latest.payroll_period), ["name", "code"], "Latest period")}</Text><Wallet size={20} color={accentForeground} /></View>
            <Text style={[styles.heroLabel, { color: accentForeground }]}>PUBLISHED NET PAY</Text>
            <Text style={[styles.heroAmount, { color: accentForeground }]} numberOfLines={1} adjustsFontSizeToFit>{money(latest.net_pay ?? latest.netPay, currency)}</Text>
            <View style={[styles.heroBreakdown, { borderTopColor: accentForeground }]}>
              <View style={styles.heroMetric}><Text style={[styles.heroDetail, { color: accentForeground }]}>Gross</Text><Text style={[styles.heroMetricValue, { color: accentForeground }]} numberOfLines={1} adjustsFontSizeToFit>{money(latest.gross_pay, currency)}</Text></View>
              <View style={styles.heroMetric}><Text style={[styles.heroDetail, { color: accentForeground }]}>Deductions</Text><Text style={[styles.heroMetricValue, { color: accentForeground }]} numberOfLines={1} adjustsFontSizeToFit>{money(latest.total_deductions, currency)}</Text></View>
            </View>
            <View style={styles.heroActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Share latest payslip" disabled={fileActionId === textValue(latest, ["id"], "")} onPress={() => void sharePayslip(latest)} style={styles.heroDownload}>
                <ShareRegular width={16} height={16} primaryFill={accentForeground} /><Text style={[styles.heroDownloadText, { color: accentForeground }]}>Share payslip</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Download latest payslip" disabled={fileActionId === textValue(latest, ["id"], "")} onPress={() => void downloadPayslip(latest)} style={styles.heroDownload}>
                <Download size={16} color={accentForeground} /><Text style={[styles.heroDownloadText, { color: accentForeground }]}>Download</Text>
              </Pressable>
            </View>
          </View>
        ) : !overviewQuery.isLoading && Object.keys(estimate).length > 0 ? (
          <View style={[styles.noPayHero, { backgroundColor: surface, borderColor: border, borderWidth: StyleSheet.hairlineWidth }]}>
            <Text style={[styles.cardTitle, { color: foreground }]}>Salary estimate · {periodLabel(estimate.period)}</Text>
            <Text style={[styles.summaryLabel, { color: muted }]}>{estimate.netSalary == null ? 'Basic salary' : 'Estimated net pay'}</Text>
            <Text style={[styles.summaryValue, { color: foreground }]}>{money(estimate.netSalary ?? estimate.basicSalary, textValue(estimate, ['currency'], currency))}</Text>
            <Text style={[styles.subtitle, { color: muted }]}>Based on your current salary assignment. Final pay and payment details appear after payroll is published.</Text>
          </View>
        ) : !payslipsQuery.isLoading && !overviewQuery.isLoading && !payslipsQuery.isError && !overviewQuery.isError ? (
          <View style={[styles.noPayHero, { backgroundColor: surface, borderColor: border, borderWidth: StyleSheet.hairlineWidth }]}>
            <FileText size={23} color={accent} />
            <Text style={[styles.cardTitle, { color: foreground }]}>No published payslip yet</Text>
            <Text style={[styles.subtitle, { color: muted }]}>Your payslip will appear here when payroll publishes it.</Text>
          </View>
        ) : null}

        {hasYearToDate ? <View
          style={[
            styles.summaryCard,
            { backgroundColor: surface, borderColor: border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: foreground }]}>
            Year to date
          </Text>
          <View style={styles.summaryGrid}>
            {[
              ["Gross pay", ytd.gross_pay],
              ["Deductions", ytd.deductions],
              ["Net pay", ytd.net_pay],
            ].map(([label, value]) => (
              <View key={String(label)} style={styles.summaryItem}>
                <Text style={[styles.summaryLabel, { color: muted }]}>
                  {String(label)}
                </Text>
                <Text style={[styles.summaryValue, { color: foreground }]}>
                  {money(
                    value,
                    total ? textValue(total,['currency'],currency) : annualStatements.length ? textValue(annualStatements[0], ['currency'], currency) : currency,
                  )}
                </Text>
              </View>
            ))}
          </View>
        </View> : null}

        <Pressable accessibilityRole="button" accessibilityLabel={`Open salary history for ${historyYear}`} onPress={() => setHistoryOpen(true)} style={[styles.historyEntry, { borderColor: border, backgroundColor: surface }]}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={[styles.cardTitle, { color: foreground }]}>Salary history</Text>
            <Text style={[styles.summaryLabel, { color: muted }]}>View published pay, earnings and deductions</Text>
          </View>
          <Text style={[styles.subtitle, { color: accent, fontWeight: '700' }]}>{historyYear}</Text>
          <ChevronRight size={18} color={accent} />
        </Pressable>

        <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
          <View style={styles.accountHeading}><Building2 size={20} color={accent} /><Text style={[styles.cardTitle, { color: foreground }]}>Payment account</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="View primary payment account" disabled={!listedPrimaryBank} onPress={() => setSelectedBankAccount(listedPrimaryBank)} style={styles.accountOverview}>
            <View style={styles.lineRow}><Text style={[styles.subtitle, { color: muted, flex: 1 }]}>Bank</Text><View style={styles.bankSummaryValue}>{currentBankName ? <BankLogo uri={currentBankLogo} color={accent} /> : null}<Text style={[styles.subtitle, { color: foreground, flexShrink: 1, textAlign: "right" }]}>{currentBankName || "Not provided"}</Text></View></View>
            <View style={styles.lineRow}><Text style={[styles.subtitle, { color: muted, flex: 1 }]}>Account</Text><Text style={[styles.subtitle, { color: foreground }]}>{textValue(bank, ["account_number_masked"], maskedAccountNumber(bank.account_number))}</Text></View>
            {listedPrimaryBank ? <Text style={[styles.summaryLabel, { color: accent }]}>View account details</Text> : null}
          </Pressable>
          {employeeBankAccounts.filter((account) => account.id !== listedPrimaryBank?.id).map((account, index) => (
            <Pressable key={textValue(account, ["id"], String(index))} accessibilityRole="button" onPress={() => setSelectedBankAccount(account)} style={[styles.lineRow, { paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}>
              <Text style={[styles.subtitle, { color: foreground, flex: 1 }]}>{textValue(account, ["bank_name"], "Bank account")} · {maskedAccountNumber(account.account_number)}</Text>
              <Text style={[styles.subtitle, { color: accent }]}>View</Text>
            </Pressable>
          ))}
          <View style={styles.bankActions}>
            {listedPrimaryBank ? <View style={styles.bankAction}><FluentButton size="small" appearance="secondary" block onPress={() => openBankForm(listedPrimaryBank)}>Change account</FluentButton></View> : null}
            <View style={styles.bankAction}><FluentButton size="small" appearance={listedPrimaryBank ? 'secondary' : 'primary'} block onPress={() => openBankForm()}>Add bank account</FluentButton></View>
          </View>
          <View style={styles.accountNote}><FluentSystemIcon name="info" size={17} color={accent} /><Text style={[styles.summaryLabel, { color: muted, flex: 1 }]}>HR reviews account changes before payroll uses them.</Text></View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={[styles.cardTitle, { color: foreground }]}>
            Payslips
          </Text>
          <Text style={[styles.subtitle, { color: muted }]}>
            {payslipTotal} matching
          </Text>
        </View>
        <View style={styles.payslipSearchRow}>
          <FluentInput value={payslipSearch} onChangeText={setPayslipSearch} placeholder="Search period or reference" accessibilityLabel="Search payslips" wrapperStyle={{ flex: 1, marginBottom: 0 }} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Filter payslips${activeFilterCount ? `, ${activeFilterCount} active` : ''}`} onPress={() => { setDraftFilters(payslipFilters); setFilterError(''); setFiltersOpen(true); }} style={[styles.filterButton, { borderColor: activeFilterCount ? accent : border }]}>
            <SlidersHorizontal size={18} color={accent} />
            <Text style={[styles.summaryLabel, { color: accent, fontWeight: '700' }]}>{activeFilterCount || 'Filters'}</Text>
          </Pressable>
        </View>

        {payslipsQuery.isLoading ? (
          <View style={styles.loading}>
            <LoadingIndicator />
            <Text style={[styles.subtitle, { color: muted }]}>
              Loading payslips…
            </Text>
          </View>
        ) : payslipsQuery.isError ? <View style={[styles.errorCard, { borderColor: COLORS.error }]}><Text style={[styles.subtitle, { color: COLORS.error }]}>Payslips could not be loaded.</Text><FluentButton size="small" appearance="secondary" onPress={() => void payslipsQuery.refetch()}>Retry</FluentButton></View> : payslips.length === 0 ? (
          <Text style={[styles.subtitle, { color: muted }]}>No payslips match these filters.</Text>
        ) : (
          payslips.map((value) => {
            const row = asRecord(value);
            const id = textValue(row, ["id"], "");
            const currency = textValue(row, ["currency"], "TZS");
            const period = textValue(
              asRecord(row.payroll_period),
              ["name", "code"],
              "Payslip",
            );
            return (
              <View
                key={id}
                style={[
                  styles.payslipCard,
                  { backgroundColor: surface, borderColor: border },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void openPayslip(row)}
                  style={styles.payslipHeader}
                >
                  <View style={styles.payslipText}>
                    <Text style={[styles.cardTitle, { color: foreground }]} numberOfLines={1}>
                      {period}
                    </Text>
                    <Text style={[styles.subtitle, { color: muted }]}>
                      {textValue(row, ["payslip_no", "payslip_number", "payslipNo"])} ·{" "}
                      {textValue(row, ["status"], "Published")}
                    </Text>
                    <Text style={[styles.historyNet, { color: foreground }]}>
                      {money(row.net_pay ?? row.netPay, currency)}
                    </Text>
                  </View>
                  <View style={styles.historyActions}>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Share payslip for ${period}`} disabled={fileActionId === id} onPress={(event) => { event.stopPropagation(); void sharePayslip(row); }} style={[styles.downloadButton, { backgroundColor: accent, opacity: fileActionId === id ? 0.55 : 1 }]}>
                      {fileActionId === id ? <LoadingIndicator /> : <ShareRegular width={18} height={18} primaryFill={accentForeground} />}
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel={`Download payslip for ${period}`} disabled={fileActionId === id} onPress={(event) => { event.stopPropagation(); void downloadPayslip(row); }} style={[styles.downloadButton, { backgroundColor: surface, borderColor: border, borderWidth: StyleSheet.hairlineWidth, opacity: fileActionId === id ? 0.55 : 1 }]}>
                      <Download size={18} color={accent} />
                    </Pressable>
                  </View>
                </Pressable>
                <View style={[styles.totalsRow, { borderTopColor: border }]}>
                  <Text style={[styles.subtitle, { color: muted }]}>
                    Gross {money(row.gross_pay ?? row.grossPay, currency)}
                  </Text>
                  <Text style={[styles.subtitle, { color: muted }]}>
                    Deductions {money(row.total_deductions ?? row.totalDeductions, currency)}
                  </Text>
                </View>
                <View style={styles.historyFooter}><Text style={[styles.summaryLabel, { color: muted }]}>Issued {textValue(row, ["issued_at"]).slice(0, 10)}</Text><ChevronRight size={17} color={muted} /></View>

              </View>
            );
          })
        )}
        {payslipTotal > 20 ? <View style={styles.pagination}><FluentButton size="small" appearance="secondary" disabled={payslipPage <= 1} onPress={() => setPayslipPage((page) => Math.max(1, page - 1))}>Previous</FluentButton><Text style={[styles.summaryLabel, { color: muted }]}>Page {payslipPage}</Text><FluentButton size="small" appearance="secondary" disabled={payslipPage * 20 >= payslipTotal} onPress={() => setPayslipPage((page) => page + 1)}>Next</FluentButton></View> : null}
      </ScrollView>
      <Modal visible={historyOpen} transparent animationType="slide" onRequestClose={() => setHistoryOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailSheet, { backgroundColor: surface, borderColor: border }]}>
            <View style={styles.sectionHeading}>
              <Text style={[styles.cardTitle, { color: foreground }]}>Salary history</Text>
              <FluentButton appearance="subtle" onPress={() => setHistoryOpen(false)}>Close</FluentButton>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.detailContent}>
        <View style={styles.historyYearControls}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.summaryLabel, { color: muted }]}>Payroll year</Text>
          </View>
          <FluentInput value={historyYearDraft} onChangeText={(value) => { setHistoryYearDraft(value.replace(/\D/g, '').slice(0, 4)); setHistoryYearError(''); }} keyboardType="number-pad" accessibilityLabel="Payroll year" style={styles.historyYearInput} wrapperStyle={{ marginBottom: 0 }} />
          <FluentButton size="small" appearance="secondary" onPress={applyHistoryYear}>Show</FluentButton>
        </View>
        {historyYearError ? <Text style={[styles.summaryLabel, { color: COLORS.error }]}>{historyYearError}</Text> : null}
        {historyQuery.isLoading ? <LoadingIndicator /> : null}
        {historyQuery.isError ? <View style={[styles.errorCard, { borderColor: COLORS.error }]}><Text style={[styles.subtitle, { color: COLORS.error }]}>Salary history could not be loaded.</Text><FluentButton size="small" appearance="secondary" onPress={() => void historyQuery.refetch()}>Retry</FluentButton></View> : null}
        {!historyQuery.isLoading && !historyQuery.isError && historyByCurrency.size === 0 ? <Text style={[styles.subtitle, { color: muted }]}>No published salary history for {historyYear}.</Text> : null}
        {[...historyByCurrency.entries()].map(([groupCurrency, statements]) => {
          const ordered = [...statements].sort((a, b) => textValue(a, ['period'], '').localeCompare(textValue(b, ['period'], '')));
          const trend = ordered.slice(-8);
          const trendMax = Math.max(1, ...trend.map((row) => Number(row.grossSalary ?? row.gross_pay) || 0));
          const categoryAmounts = new Map<string, unknown[]>();
          for (const statement of statements) {
            for (const line of Array.isArray(statement.lines) ? statement.lines.map(asRecord) : []) {
              const lineCategory = textValue(line, ['category'], '');
              if (lineCategory) categoryAmounts.set(lineCategory, [...(categoryAmounts.get(lineCategory) ?? []), line.amount]);
            }
          }
          return <React.Fragment key={groupCurrency}>
            <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
              <Text style={[styles.cardTitle, { color: foreground }]}>{historyYear === new Date().getFullYear() ? 'Year to date' : 'Annual'} · {historyYear} · {groupCurrency}</Text>
              <View style={styles.summaryGrid}>
                {[
                  ['Gross pay', 'grossSalary'], ['Deductions', 'totalDeductions'],
                  ['Net pay', 'netSalary'], ['Employer contributions', 'employerContributions'],
                ].map(([label, key]) => <View key={key} style={styles.summaryItem}>
                  <Text style={[styles.summaryLabel, { color: muted }]}>{label}</Text>
                  <Text style={[styles.summaryValue, { color: foreground }]}>{money(sumMoneyValues(statements.map((row) => row[key])), groupCurrency)}</Text>
                </View>)}
              </View>
            </View>
            {trend.length > 1 ? <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
              <Text style={[styles.cardTitle, { color: foreground }]}>Pay trend · {groupCurrency}</Text>
              {trend.map((row, index) => {
                const gross = Number(row.grossSalary ?? row.gross_pay) || 0;
                const net = Number(row.netSalary ?? row.net_pay) || 0;
                return <View key={String(row.id ?? index)} style={styles.trendRow}>
                  <Text style={[styles.summaryLabel, { color: muted }]}>{periodLabel(row.period)}</Text>
                  <View style={styles.trendBars}>
                    <View style={[styles.trendBar, { width: `${Math.max(0, gross / trendMax * 100)}%`, backgroundColor: accent }]} />
                    <View style={[styles.trendBar, { width: `${Math.max(0, net / trendMax * 100)}%`, backgroundColor: COLORS.success }]} />
                  </View>
                  <Text style={[styles.summaryLabel, { color: foreground }]}>{money(row.netSalary ?? row.net_pay, groupCurrency)}</Text>
                </View>;
              })}
              <Text style={[styles.summaryLabel, { color: muted }]}>Primary bar: gross · Green bar: net</Text>
            </View> : null}
            {categoryAmounts.size > 0 ? <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
              <Text style={[styles.cardTitle, { color: foreground }]}>Earnings & deductions · {groupCurrency}</Text>
              <Text style={[styles.summaryLabel, { color: muted }]}>Totals from published payslip lines for {historyYear}</Text>
              {[...categoryAmounts.keys()].sort((a, b) => (Object.keys(CATEGORY_LABELS).indexOf(a) < 0 ? 999 : Object.keys(CATEGORY_LABELS).indexOf(a)) - (Object.keys(CATEGORY_LABELS).indexOf(b) < 0 ? 999 : Object.keys(CATEGORY_LABELS).indexOf(b))).map((key) => <View key={key} style={[styles.categoryRow, { borderTopColor: border }]}>
                <Text style={[styles.subtitle, { color: muted, flex: 1, minWidth: 0, flexShrink: 1 }]}>{CATEGORY_LABELS[key] ?? key.replace(/_/g, ' ').toLowerCase()}</Text>
                <Text style={[styles.subtitle, { color: foreground, fontWeight: '700', textAlign: 'right', maxWidth: '48%' }]}>{money(sumMoneyValues(categoryAmounts.get(key) ?? []), groupCurrency)}</Text>
              </View>)}
            </View> : null}
          </React.Fragment>;
        })}

        {salaryAdjustments.length > 0 ? <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
          <Text style={[styles.cardTitle, { color: foreground }]}>Salary changes · {historyYear}</Text>
          {salaryAdjustments.map((row, index) => <View key={`${String(row.effectiveFrom)}-${index}`} style={[styles.lineRow, { justifyContent: 'space-between' }]}>
            <Text style={[styles.subtitle, { color: muted }]}>{dateLabel(row.effectiveFrom)}</Text>
            <Text style={[styles.subtitle, { color: foreground }]}>{money(row.basicSalary, textValue(row, ['currency'], currency))}</Text>
          </View>)}
        </View> : null}

            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={filtersOpen} transparent animationType="slide" onRequestClose={() => setFiltersOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailSheet, { backgroundColor: surface, borderColor: border }]}>
            <View style={styles.sectionHeading}>
              <Text style={[styles.cardTitle, { color: foreground }]}>Filter payslips</Text>
              <FluentButton appearance="subtle" onPress={() => setFiltersOpen(false)}>Close</FluentButton>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.detailContent}>
              <FluentInput label="Payroll year" value={draftFilters.year} onChangeText={(year) => { setDraftFilters((current) => ({ ...current, year: year.replace(/\D/g, '').slice(0, 4) })); setFilterError(''); }} placeholder="Any year" keyboardType="number-pad" />
              <Text style={[styles.fieldLabel, { color: foreground }]}>Month</Text>
              <View style={styles.filterChoiceGrid}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: draftFilters.month === null }} onPress={() => setDraftFilters((current) => ({ ...current, month: null }))} style={[styles.filterChoice, { borderColor: draftFilters.month === null ? accent : border, backgroundColor: draftFilters.month === null ? `${accent}18` : background }]}><Text style={{ color: draftFilters.month === null ? accent : foreground }}>All</Text></Pressable>
                {MONTHS.map((month, index) => <Pressable key={index} accessibilityRole="button" accessibilityState={{ selected: draftFilters.month === index + 1 }} onPress={() => setDraftFilters((current) => ({ ...current, month: index + 1 }))} style={[styles.filterChoice, { borderColor: draftFilters.month === index + 1 ? accent : border, backgroundColor: draftFilters.month === index + 1 ? `${accent}18` : background }]}><Text style={{ color: draftFilters.month === index + 1 ? accent : foreground }}>{month}</Text></Pressable>)}
              </View>
              <Text style={[styles.fieldLabel, { color: foreground }]}>Payment status</Text>
              <View style={styles.filterChoiceGrid}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: draftFilters.paymentStatus === null }} onPress={() => setDraftFilters((current) => ({ ...current, paymentStatus: null }))} style={[styles.filterChoice, { borderColor: draftFilters.paymentStatus === null ? accent : border, backgroundColor: draftFilters.paymentStatus === null ? `${accent}18` : background }]}><Text style={{ color: draftFilters.paymentStatus === null ? accent : foreground }}>All</Text></Pressable>
                {PAYMENT_STATUSES.map((status) => <Pressable key={status} accessibilityRole="button" accessibilityState={{ selected: draftFilters.paymentStatus === status }} onPress={() => setDraftFilters((current) => ({ ...current, paymentStatus: status }))} style={[styles.filterChoice, { borderColor: draftFilters.paymentStatus === status ? accent : border, backgroundColor: draftFilters.paymentStatus === status ? `${accent}18` : background }]}><Text style={{ color: draftFilters.paymentStatus === status ? accent : foreground }}>{status.charAt(0) + status.slice(1).toLowerCase()}</Text></Pressable>)}
              </View>
              <FluentDateField label="From" value={draftFilters.from} onChange={(from) => { setDraftFilters((current) => ({ ...current, from })); setFilterError(''); }} clearable />
              <FluentDateField label="To" value={draftFilters.to} onChange={(to) => { setDraftFilters((current) => ({ ...current, to })); setFilterError(''); }} clearable />
              {filterError ? <Text style={[styles.subtitle, { color: COLORS.error }]}>{filterError}</Text> : null}
            </ScrollView>
            <View style={styles.detailActions}>
              <FluentButton appearance="secondary" onPress={() => { setDraftFilters(EMPTY_PAYSLIP_FILTERS); setFilterError(''); }}>Clear</FluentButton>
              <FluentButton onPress={applyPayslipFilters}>Apply filters</FluentButton>
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={selectedPayslip !== null} transparent animationType="slide" onRequestClose={() => setSelectedPayslip(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailSheet, { backgroundColor: surface, borderColor: border }]}>
            <View style={styles.sectionHeading}>
              <Text style={[styles.cardTitle, { color: foreground }]}>Payslip details</Text>
              <FluentButton appearance="subtle" onPress={() => setSelectedPayslip(null)}>Close</FluentButton>
            </View>
            <ScrollView contentContainerStyle={styles.detailContent}>
              {detailLoading ? <LoadingIndicator /> : null}
              {selectedPayslip ? (
                <>
                  {[
                    ["Period", textValue(asRecord(selectedPayslip.payroll_period), ["name", "code"])],
                    ["Status", textValue(selectedPayslip, ["status"])],
                    ["Basic salary", money(selectedPayslip.basicSalary, detailCurrency)],
                    ["Gross pay", money(selectedPayslip.gross_pay ?? selectedPayslip.grossPay, detailCurrency)],
                    ["Deductions", money(selectedPayslip.total_deductions ?? selectedPayslip.totalDeductions, detailCurrency)],
                    ["Tax", money(selectedPayslip.tax_amount ?? selectedPayslip.taxAmount, detailCurrency)],
                    ["Net pay", money(selectedPayslip.net_pay ?? selectedPayslip.netPay, detailCurrency)],
                    ["Employer contributions", money(selectedPayslip.employerContributions, detailCurrency)],
                    ["Payment date", dateLabel(selectedPayslip.paymentDate)],
                    ["Employee", textValue(asRecord(selectedPayslip.employee), ["full_name", "name"], textValue(asRecord(auth.user), ["fullName", "full_name", "name"]))],
                    ["Reference", textValue(selectedPayslip, ["reference", "payslip_no"])],
                    ["Published", dateLabel(selectedPayslip.publishedAt ?? selectedPayslip.issued_at)],
                  ].map(([label, value]) => (
                    <View key={label} style={[styles.detailRow, { borderBottomColor: border }]}>
                      <Text style={[styles.subtitle, { color: muted }]}>{label}</Text>
                      <Text style={[styles.body, { color: foreground }]}>{value}</Text>
                    </View>
                  ))}
                  {(["earnings", "deductions"] as const).map((key) => {
                    const aliases = key === "earnings" ? ["earnings", "earning_lines", "earningLines"] : ["deductions", "deduction_lines", "deductionLines"];
                    const source = aliases.map((alias) => selectedPayslip[alias]).find(Array.isArray);
                    const lines = Array.isArray(source) ? source.map(asRecord) : [];
                    return lines.length ? (
                      <View key={key} style={styles.detailContent}>
                        <Text style={[styles.cardTitle, { color: foreground }]}>{key === "earnings" ? "Earnings" : "Deductions"}</Text>
                        {lines.map((line, index) => (
                          <View key={index} style={styles.lineRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.subtitle, { color: foreground }]}>{textValue(line, ["name", "component_name", "componentName", "code"], "Pay item")}</Text>
                              {textValue(line, ["description"], "") ? <Text style={[styles.summaryLabel, { color: muted }]}>{textValue(line, ["description"])}</Text> : null}
                            </View>
                            <Text style={[styles.subtitle, { color: foreground }]}>{money(line.amount ?? line.value, detailCurrency)}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null;
                  })}
                  {(['NON_CASH_BENEFIT', 'EMPLOYER_CONTRIBUTION'] as const).map((category) => {
                    const lines = Array.isArray(selectedPayslip.lines) ? selectedPayslip.lines.map(asRecord).filter((line) => line.category === category) : [];
                    return lines.length ? <View key={category} style={styles.detailContent}>
                      <Text style={[styles.cardTitle, { color: foreground }]}>{category === 'NON_CASH_BENEFIT' ? 'Benefits in kind' : 'Employer contributions'}</Text>
                      {lines.map((line, index) => <View key={index} style={styles.lineRow}><Text style={[styles.subtitle, { color: foreground, flex: 1 }]}>{textValue(line, ['label', 'code'])}</Text><Text style={[styles.subtitle, { color: foreground }]}>{money(line.amount, detailCurrency)}</Text></View>)}
                    </View> : null;
                  })}
                </>
              ) : null}
            </ScrollView>
            {selectedPayslip ? <View style={styles.detailActions}>
              <FluentButton onPress={() => void sharePayslip(selectedPayslip)} loading={fileActionId === textValue(selectedPayslip, ["id"], "")}>Share payslip</FluentButton>
              <FluentButton appearance="secondary" onPress={() => void downloadPayslip(selectedPayslip)} disabled={fileActionId === textValue(selectedPayslip, ["id"], "")}>Download</FluentButton>
            </View> : null}
          </View>
        </View>
      </Modal>
      <Modal visible={selectedBankAccount !== null} transparent animationType="slide" onRequestClose={() => setSelectedBankAccount(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailSheet, { backgroundColor: surface, borderColor: border }]}>
            <View style={styles.sectionHeading}>
              <Text style={[styles.cardTitle, { color: foreground }]}>Payment account</Text>
              <View style={styles.accountDetailActions}>
                {selectedBankAccount ? <Pressable accessibilityRole="button" accessibilityLabel="Share payment account details" onPress={() => void shareAccountDetails(selectedBankAccount)} style={styles.accountIconButton}>
                  <ShareRegular width={20} height={20} primaryFill={accent} />
                </Pressable> : null}
                <FluentButton appearance="subtle" onPress={() => setSelectedBankAccount(null)}>Close</FluentButton>
              </View>
            </View>
            {selectedBankAccount ? <>
              {bankFields.map(([key, label]) => {
                const value = textValue(selectedBankAccount, [key], key === "account_number" ? textValue(selectedBankAccount, ["account_number_masked"]) : "—");
                return <View key={key} style={[styles.lineRow, { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: border }]}>
                  <Text style={[styles.subtitle, { color: muted }]}>{label}</Text>
                  <Text selectable style={[styles.subtitle, { color: foreground, flex: 1, textAlign: "right" }]}>{value}</Text>
                  {key === "account_number" && textValue(selectedBankAccount, ["account_number", "accountNumber"], "") ? <Pressable accessibilityRole="button" accessibilityLabel="Copy account number" onPress={() => void copyAccountNumber(selectedBankAccount)} style={styles.accountIconButton}>
                    <CopyRegular width={20} height={20} primaryFill={accent} />
                  </Pressable> : null}
                </View>;
              })}
            </> : null}
          </View>
        </View>
      </Modal>
      <Modal visible={bankFormOpen} transparent animationType="slide" onRequestClose={() => setBankFormOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.detailSheet, { backgroundColor: surface, borderColor: border }]}>
            <View style={styles.sectionHeading}>
              <Text style={[styles.cardTitle, { color: foreground }]}>{bankAccountId ? "Change bank account" : "Add bank account"}</Text>
              <FluentButton appearance="subtle" onPress={() => setBankFormOpen(false)}>Close</FluentButton>
            </View>
            <Text style={[styles.subtitle, { color: muted }]}>{bankAccountId ? "Change only the details you need." : "Enter the account details below."}</Text>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.detailContent}>
              <View>
                <Text style={[styles.fieldLabel, { color: foreground }]}>Bank name</Text>
                {manualBankName ? <>
                  <FluentInput fluentUnderline inputRef={(node) => { bankInputRefs.current.bank_name = node; }} value={bankForm.bank_name} onChangeText={(value) => setBankForm((current) => ({ ...current, bank_name: value }))} placeholder="Enter bank name" autoCapitalize="words" returnKeyType="next" onSubmitEditing={() => focusBankField("account_name")} blurOnSubmit={false} />
                  <FluentButton appearance="subtle" onPress={() => { setManualBankName(false); setBankPickerOpen(true); }}>Choose from bank list</FluentButton>
                </> : <>
                  <Pressable accessibilityRole="button" onPress={() => setBankPickerOpen((open) => !open)} style={[styles.bankPicker, { borderColor: border, borderBottomColor: bankPickerOpen ? accent : muted, borderBottomWidth: bankPickerOpen ? 3 : 1, backgroundColor: background }]}>{bankForm.bank_name ? <BankLogo uri={selectedBankLogo} color={accent} /> : null}<Text style={{ color: bankForm.bank_name ? foreground : muted, flex: 1 }}>{bankForm.bank_name || "Choose a bank"}</Text><ChevronRight size={17} color={muted} /></Pressable>
                  {bankPickerOpen ? <View style={[styles.bankOptions, { borderColor: border }]}>
                    <FluentButton appearance="subtle" onPress={() => { setManualBankName(true); setBankPickerOpen(false); }}>Enter bank name manually</FluentButton>
                    <FluentInput fluentUnderline value={bankSearch} onChangeText={setBankSearch} placeholder="Search banks" autoCorrect={false} />
                    {banksQuery.isLoading ? <LoadingIndicator /> : filteredBanks.map((option) => <Pressable key={option.name} accessibilityRole="button" onPress={() => { setBankForm((current) => ({ ...current, bank_name: option.name })); setBankPickerOpen(false); setBankSearch(""); }} style={[styles.bankOption, { borderBottomColor: border }]}><BankLogo uri={bankLogoUri(option.logoUrl)} color={accent} /><Text style={{ color: foreground, flex: 1 }}>{option.name}</Text></Pressable>)}
                    {banksQuery.isError || (!banksQuery.isLoading && filteredBanks.length === 0) ? <Text style={[styles.summaryLabel, { color: muted }]}>No matching bank in the directory.</Text> : null}
                  </View> : null}
                </>}
              </View>
              {bankFields.filter(([key]) => key !== "bank_name").map(([key, label], index, fields) => {
                const next = fields[index + 1]?.[0];
                return <FluentInput fluentUnderline key={key} inputRef={(node) => { bankInputRefs.current[key] = node; }} label={`${label}${key === "account_number" ? " *" : ""}`} value={bankForm[key]} onChangeText={(value) => setBankForm((current) => ({ ...current, [key]: value }))} autoCapitalize={key === "account_number" ? "none" : "words"} autoCorrect={false} keyboardType={key === "account_number" ? "number-pad" : "default"} returnKeyType={next ? "next" : "done"} onSubmitEditing={() => next && focusBankField(next)} blurOnSubmit={!next} />;
              })}
            </ScrollView>
            <FluentButton onPress={() => void saveBankForm()} loading={bankSaving}>Send to HR</FluentButton>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default PayrollScreen;

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  headingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  headingCopy: { flex: 1, gap: 4 },
  eyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1.6 },
  title: { fontSize: 25, fontWeight: "800" },
  subtitle: { fontSize: 13, lineHeight: 19 },
  body: { fontSize: 15, fontWeight: "600" },
  iconButton: {
    width: 42,
    height: 42,
    borderWidth: 1,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: { borderRadius: 10, padding: 16, gap: 6 },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroIcon: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  heroPeriod: { fontSize: 12, fontWeight: "700" },
  heroLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  heroAmount: { fontSize: 29, fontWeight: "800", marginBottom: 2 },
  heroBreakdown: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, flexDirection: 'row', gap: 12 },
  heroMetric: { flex: 1, minWidth: 0, gap: 2 },
  heroMetricValue: { fontSize: 12, fontWeight: '700' },
  heroDetail: { fontSize: 12 },
  heroDownload: { minHeight: 36, flexDirection: "row", gap: 7, alignItems: "center", justifyContent: "center", marginTop: 2, alignSelf: 'flex-start' },
  heroActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 20 },
  heroDownloadText: { fontSize: 13, fontWeight: "700" },
  summaryCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 14, gap: 10 },
  accountOverview: { gap: 8 },
  accountDetailActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  accountIconButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  noPayHero: { borderRadius: 8, padding: 15, gap: 7 },
  noPayIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  historyEntry: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 14, minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10 },
  historyYearControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  historyYearInput: { width: 88, textAlign: 'center' },
  categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8 },
  payslipSearchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  filterButton: { minHeight: 46, minWidth: 74, borderWidth: 1, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  filterChoiceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChoice: { minHeight: 36, minWidth: 55, borderWidth: 1, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  summaryItem: { width: "50%", gap: 5, paddingRight: 8 },
  summaryLabel: { fontSize: 12 },
  summaryValue: { fontSize: 15, fontWeight: "700" },
  sectionHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  loading: {
    minHeight: 130,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  emptyCard: {
    minHeight: 170,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 20,
    borderWidth: 1,
    borderRadius: 8,
  },
  errorCard: { padding: 14, borderWidth: 1, borderRadius: 8, gap: 5 },
  payslipCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 13, gap: 8 },
  pagination: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  payslipHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  historyActions: { flexDirection: 'row', gap: 6 },
  detailActions: { flexDirection: 'row', gap: 8 },
  payslipText: { flex: 1, gap: 4 },
  netPay: { fontSize: 18, fontWeight: "800", marginTop: 4 },
  historyNet: { fontSize: 18, fontWeight: "800", marginTop: 7 },
  historyFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  accountHeading: { flexDirection: "row", alignItems: "center", gap: 9 },
  bankSummaryValue: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 7, flexShrink: 1 },
  bankActions: { flexDirection: "row", gap: 8 },
  bankAction: { flex: 1 },
  accountNote: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 3 },
  messageBar: { flexDirection: "row", alignItems: "flex-start", gap: 10, borderWidth: 1, borderRadius: 8, padding: 11 },
  messageBody: { flex: 1, gap: 3 },
  messageTitle: { fontSize: 12, fontWeight: "700" },
  fieldLabel: { fontSize: 12, fontWeight: "600", marginBottom: 6 },
  bankPicker: { minHeight: 48, borderWidth: 1, borderRadius: 4, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  bankOptions: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 10, marginTop: 5 },
  bankOption: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 5 },
  bankLogo: { width: 24, height: 24, alignItems: "center", justifyContent: "center" },
  downloadButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  totalsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  breakdown: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    gap: 9,
  },
  lineRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  trendRow: { gap: 4 },
  trendBars: { gap: 3 },
  trendBar: { height: 5, borderRadius: 3 },
  modalOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.42)" },
  detailSheet: { maxHeight: "85%", borderTopWidth: 1, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, gap: 12 },
  detailContent: { gap: 12, paddingBottom: 16 },
  detailRow: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  bankField: { gap: 5 },
  bankInput: { borderWidth: 1, minHeight: 42, paddingHorizontal: 12, fontSize: 15 },
});
