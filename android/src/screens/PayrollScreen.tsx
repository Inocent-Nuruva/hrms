import { showFluentDialog } from '../components/ui/fluent-dialog';
import React from "react";
import {
  Image,
  Modal,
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
import { Download, FileText, ChevronRight, Wallet, Building2 } from "lucide-react-native";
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
import { FluentSystemIcon } from "../components/ui/fluent-system-icon";
import { useAuth } from "../hooks/useAuth";
import { useThemePreference } from "../hooks/useThemePreference";
import { useAppAccent, useAppAccentForeground } from "../hooks/useAppAccent";
import { useToast } from "../hooks/useToast";
import { api } from "../lib/api";
import { COLORS } from "../lib/config";
import { API_BASE_URL } from "../lib/config";

type PayrollRecord = Record<string, unknown>;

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
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount)
    ? `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";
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
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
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

  const payslipsQuery = useQuery({
    queryKey: ["myPayrollPayslips"],
    queryFn: () => api.listMyPayslips(),
    enabled: auth.isAuthenticated,
  });
  const summaryQuery = useQuery({
    queryKey: ["myPayrollSummary", new Date().getFullYear()],
    queryFn: () => api.getMyPayrollSummary(),
    enabled: auth.isAuthenticated,
  });
  const banksQuery = useQuery({ queryKey: ["companyBankDirectory"], queryFn: () => api.listCompanyBanks(), enabled: auth.isAuthenticated });
  const banks = (banksQuery.data ?? []).map((row) => ({ name: textValue(row, ["name"], ""), logoUrl: textValue(row, ["logo_url", "logoUrl"], "") })).filter((bank) => bank.name).sort((a, b) => a.name.localeCompare(b.name));
  const filteredBanks = banks.filter((bank) => bank.name.toLowerCase().includes(bankSearch.trim().toLowerCase())).slice(0, 8);
  const selectedBankLogo = bankLogoUri(banks.find((bank) => bank.name.toLowerCase() === bankForm.bank_name.trim().toLowerCase())?.logoUrl ?? "");
  const payslips = payslipsQuery.data ?? [];
  const payrollEndpointsUnavailable = [payslipsQuery.error, summaryQuery.error].some((error) => asRecord(error).status === 404);
  const summary = asRecord(summaryQuery.data);
  const ytd = asRecord(summary.ytd);
  const hasYearToDate = [ytd.gross_pay, ytd.deductions, ytd.taxable_pay, ytd.net_pay].some((value) => value !== null && value !== undefined);
  const employeeBankAccounts = Array.isArray(asRecord(auth.employee).bank_accounts)
    ? (asRecord(auth.employee).bank_accounts as unknown[]).map(asRecord)
    : [];
  const listedPrimaryBank = employeeBankAccounts.find((account) => account.is_primary === true) ?? employeeBankAccounts[0];
  const summaryBank = asRecord(summary.bank_details);
  const bank = textValue(summaryBank, ["bank_name", "account_number_masked"], "") ? summaryBank : asRecord(listedPrimaryBank);
  const currentBankName = textValue(bank, ["bank_name"], "");
  const currentBankLogo = bankLogoUri(banks.find((entry) => entry.name.toLowerCase() === currentBankName.toLowerCase())?.logoUrl ?? "");
  const taxRows = Array.isArray(summary.tax_summary) ? summary.tax_summary.map(asRecord) : [];
  const pensionRows = Array.isArray(summary.pension_summary) ? summary.pension_summary.map(asRecord) : [];
  const salaryRows = Array.isArray(summary.salary_history) ? summary.salary_history.map(asRecord) : [];
  const latest = asRecord(payslips[0]);
  const currency = textValue(latest, ["currency"], textValue(asRecord(salaryRows[0]), ["currency"], "TZS"));
  const detailCurrency = textValue(asRecord(selectedPayslip), ["currency"], currency);
  const latestGross = Number(latest.gross_pay ?? latest.grossPay);
  const latestTax = Number(latest.tax_amount ?? latest.taxAmount);
  const latestDeductions = Number(latest.total_deductions ?? latest.totalDeductions);
  const taxTotal = taxRows.reduce((total, row) => total + (Number(row.amount) || 0), 0);
  const pensionTotal = pensionRows.reduce((total, row) => total + (Number(row.amount) || 0), 0);
  const trend = payslips.slice(0, 8).reverse().map(asRecord);
  const trendMax = Math.max(1, ...trend.map((row) => Number(row.gross_pay ?? row.grossPay) || 0));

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
      await summaryQuery.refetch();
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
      if (detail) setSelectedPayslip(detail);
    } catch (error) {
      showFluentDialog("Payslip details", error instanceof Error ? error.message : "Details are unavailable.");
    } finally {
      setDetailLoading(false);
    }
  };

  const downloadPayslip = async (row: PayrollRecord) => {
    const id = textValue(row, ["id"], "");
    if (!id || !FileSystem.cacheDirectory) return;
    setDownloadingId(id);
    try {
      const file = await api.downloadMyPayslip(id);
      const safeFilename = file.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
      const destination = `${FileSystem.cacheDirectory}${safeFilename}`;
      await FileSystem.writeAsStringAsync(destination, file.base64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(destination, {
          mimeType: "application/pdf",
          dialogTitle: "Share payslip",
          UTI: "com.adobe.pdf",
        });
      } else {
        showFluentDialog(
          "Payslip downloaded",
          `Saved ${safeFilename} to temporary app storage.`,
        );
      }
    } catch (error) {
      showFluentDialog(
        "Download failed",
        error instanceof Error
          ? error.message
          : "Could not download this payslip.",
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <SafeAreaView edges={["bottom"]} style={[styles.safeArea, { backgroundColor: background }]}>
      <MobileTopBar auth={auth} title="My payroll" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={payslipsQuery.isRefetching || summaryQuery.isRefetching}
            onRefresh={() =>
              void Promise.all([
                payslipsQuery.refetch(),
                summaryQuery.refetch(),
              ])
            }
            tintColor={accent}
          />
        }
      >
        <View style={styles.headingRow}>
          <View style={styles.headingCopy}>
            <Text style={[styles.eyebrow, { color: accent }]}>SALARY OVERVIEW</Text>
            <Text style={[styles.title, { color: foreground }]}>Your earnings</Text>
          </View>
        </View>

        {payrollEndpointsUnavailable ? (
          <View accessibilityRole="alert" style={[styles.messageBar, { backgroundColor: isDark ? "#12324A" : "#EFF6FC", borderColor: isDark ? "#285D81" : "#C7E0F4" }]}>
            <FluentSystemIcon name="info" size={18} color={accent} />
            <View style={styles.messageBody}><Text style={[styles.messageTitle, { color: foreground }]}>Payslips are not available yet</Text><Text style={[styles.summaryLabel, { color: muted }]}>The payroll service on this server has not enabled payslip access. Your bank account details remain available below.</Text></View>
          </View>
        ) : summaryQuery.isError || payslipsQuery.isError ? (
          <View style={[styles.errorCard, { borderColor: border }]}>
            <Text style={[styles.body, { color: foreground }]}>
              Payroll information could not be loaded.
            </Text>
            <Text style={[styles.subtitle, { color: muted }]}>
              Pull down to retry. If the problem continues, contact HR.
            </Text>
          </View>
        ) : null}

        {payslips.length > 0 ? (
          <View style={[styles.heroCard, { backgroundColor: accent }]}>
            <View style={styles.heroTop}><View style={styles.heroIcon}><Wallet size={21} color={accentForeground} /></View><Text style={styles.heroPeriod}>{textValue(asRecord(latest.payroll_period), ["name", "code"], "Latest period")}</Text></View>
            <Text style={styles.heroLabel}>LATEST NET PAY</Text>
            <Text style={[styles.heroAmount, { color: accentForeground }]} numberOfLines={1} adjustsFontSizeToFit>{money(latest.net_pay ?? latest.netPay, currency)}</Text>
            <View style={styles.heroBreakdown}>
              {[
                ["Gross earnings", latestGross],
                ["Tax", latestTax],
                ["Other deductions", Number.isFinite(latestDeductions) ? latestDeductions - (Number.isFinite(latestTax) ? latestTax : 0) : undefined],
              ].map(([label, amount]) => (
                <View key={String(label)} style={styles.lineRow}>
                  <Text style={[styles.heroDetail, { flex: 1 }]}>{String(label)}</Text>
                  <Text style={styles.heroDetail}>{money(amount, currency)}</Text>
                </View>
              ))}
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Download latest payslip" disabled={downloadingId === textValue(latest, ["id"], "")} onPress={() => void downloadPayslip(latest)} style={styles.heroDownload}>
              <Download size={17} color={accent} /><Text style={[styles.heroDownloadText, { color: accent }]}>Download payslip</Text>
            </Pressable>
          </View>
        ) : !payslipsQuery.isLoading && !payslipsQuery.isError ? (
          <View style={[styles.noPayHero, { backgroundColor: isDark ? COLORS.surfaceVariantDark : "#EEF6FF" }]}>
            <View style={[styles.noPayIcon, { backgroundColor: surface }]}><FileText size={23} color={accent} /></View>
            <Text style={[styles.cardTitle, { color: foreground }]}>Your first payslip will appear here</Text>
            <Text style={[styles.subtitle, { color: muted }]}>Once payroll publishes a statement, you can view and download it from this page.</Text>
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
              ["Taxable pay", ytd.taxable_pay],
              ["Net pay", ytd.net_pay],
              ["Tax paid", summaryQuery.data ? taxTotal : undefined],
              ["Pension", summaryQuery.data ? pensionTotal : undefined],
            ].map(([label, value]) => (
              <View key={String(label)} style={styles.summaryItem}>
                <Text style={[styles.summaryLabel, { color: muted }]}>
                  {String(label)}
                </Text>
                <Text style={[styles.summaryValue, { color: foreground }]}>
                  {money(
                    value,
                    textValue(asRecord(payslips[0]), ["currency"], "TZS"),
                  )}
                </Text>
              </View>
            ))}
          </View>
        </View> : null}

        {trend.length > 0 ? (
          <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
            <Text style={[styles.cardTitle, { color: foreground }]}>Pay trend</Text>
            {trend.map((row, index) => {
              const gross = Number(row.gross_pay ?? row.grossPay) || 0;
              const net = Number(row.net_pay ?? row.netPay) || 0;
              return (
                <View key={String(row.id ?? index)} style={styles.trendRow}>
                  <Text style={[styles.summaryLabel, { color: muted }]} numberOfLines={1}>{textValue(asRecord(row.payroll_period), ["name", "code"], "Period")}</Text>
                  <View style={styles.trendBars}>
                    <View style={[styles.trendBar, { width: `${Math.max(0, gross / trendMax * 100)}%`, backgroundColor: accent }]} />
                    <View style={[styles.trendBar, { width: `${Math.max(0, net / trendMax * 100)}%`, backgroundColor: COLORS.success }]} />
                  </View>
                  <Text style={[styles.summaryLabel, { color: foreground }]}>{money(net, currency)}</Text>
                </View>
              );
            })}
            <Text style={[styles.summaryLabel, { color: muted }]}>Primary bar: gross · Green bar: net</Text>
          </View>
        ) : null}

        <View style={[styles.summaryCard, { backgroundColor: surface, borderColor: border }]}>
          <View style={styles.accountHeading}><Building2 size={20} color={accent} /><Text style={[styles.cardTitle, { color: foreground }]}>Payment account</Text></View>
          <Pressable accessibilityRole="button" accessibilityLabel="View primary payment account" onPress={() => setSelectedBankAccount(listedPrimaryBank ?? bank)} style={styles.accountOverview}>
            <View style={styles.lineRow}><Text style={[styles.subtitle, { color: muted, flex: 1 }]}>Bank</Text><View style={styles.bankSummaryValue}>{currentBankName ? <BankLogo uri={currentBankLogo} color={accent} /> : null}<Text style={[styles.subtitle, { color: foreground, flexShrink: 1, textAlign: "right" }]}>{currentBankName || "Not provided"}</Text></View></View>
            <View style={styles.lineRow}><Text style={[styles.subtitle, { color: muted, flex: 1 }]}>Account</Text><Text style={[styles.subtitle, { color: foreground }]}>{textValue(bank, ["account_number_masked"], maskedAccountNumber(bank.account_number))}</Text></View>
            <Text style={[styles.summaryLabel, { color: accent }]}>View account details</Text>
          </Pressable>
          {employeeBankAccounts.filter((account) => account.id !== listedPrimaryBank?.id).map((account, index) => (
            <Pressable key={textValue(account, ["id"], String(index))} accessibilityRole="button" onPress={() => setSelectedBankAccount(account)} style={[styles.lineRow, { paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: border }]}>
              <Text style={[styles.subtitle, { color: foreground, flex: 1 }]}>{textValue(account, ["bank_name"], "Bank account")} · {maskedAccountNumber(account.account_number)}</Text>
              <Text style={[styles.subtitle, { color: accent }]}>View</Text>
            </Pressable>
          ))}
          <View style={styles.bankActions}>
            {listedPrimaryBank ? <View style={styles.bankAction}><FluentButton appearance="primary" block onPress={() => openBankForm(listedPrimaryBank)}>Change account</FluentButton></View> : null}
            <View style={styles.bankAction}><FluentButton appearance="primary" block onPress={() => openBankForm()}>Add bank account</FluentButton></View>
          </View>
          <View accessibilityRole="alert" style={[styles.messageBar, { backgroundColor: isDark ? "#12324A" : "#EFF6FC", borderColor: isDark ? "#285D81" : "#C7E0F4" }]}>
            <FluentSystemIcon name="info" size={18} color={accent} />
            <View style={styles.messageBody}><Text style={[styles.messageTitle, { color: foreground }]}>Account changes need approval</Text><Text style={[styles.summaryLabel, { color: muted }]}>HR reviews changes before payroll uses a new account.</Text></View>
          </View>
        </View>

        <View style={styles.sectionHeading}>
          <Text style={[styles.cardTitle, { color: foreground }]}>
            Payslip history
          </Text>
          <Text style={[styles.subtitle, { color: muted }]}>
            {payslips.length} available
          </Text>
        </View>

        {payslipsQuery.isLoading ? (
          <View style={styles.loading}>
            <LoadingIndicator />
            <Text style={[styles.subtitle, { color: muted }]}>
              Loading payslips…
            </Text>
          </View>
        ) : payslipsQuery.isError || payslips.length === 0 ? null : (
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
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Download payslip for ${period}`}
                    disabled={downloadingId === id}
                    onPress={(event) => { event.stopPropagation(); void downloadPayslip(row); }}
                    style={[
                      styles.downloadButton,
                      {
                        backgroundColor: accent,
                        opacity: downloadingId === id ? 0.55 : 1,
                      },
                    ]}
                  >
                    {downloadingId === id ? (
                      <LoadingIndicator />
                    ) : (
                      <Download size={18} color={accentForeground} />
                    )}
                  </Pressable>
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
      </ScrollView>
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
                    ["Gross pay", money(selectedPayslip.gross_pay ?? selectedPayslip.grossPay, detailCurrency)],
                    ["Deductions", money(selectedPayslip.total_deductions ?? selectedPayslip.totalDeductions, detailCurrency)],
                    ["Tax", money(selectedPayslip.tax_amount ?? selectedPayslip.taxAmount, detailCurrency)],
                    ["Net pay", money(selectedPayslip.net_pay ?? selectedPayslip.netPay, detailCurrency)],
                    ["Employee", textValue(asRecord(selectedPayslip.employee), ["full_name", "name"], textValue(asRecord(auth.user), ["fullName", "full_name", "name"]))],
                    ["Payroll number", textValue(selectedPayslip, ["payroll_number", "payrollNumber"])],
                    ["Issued", textValue(selectedPayslip, ["issued_at", "issuedAt"]).slice(0, 10)],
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
                </>
              ) : null}
            </ScrollView>
            {selectedPayslip ? <FluentButton onPress={() => void downloadPayslip(selectedPayslip)} loading={downloadingId === textValue(selectedPayslip, ["id"], "")}>Download payslip</FluentButton> : null}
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
  content: { padding: 18, paddingBottom: 40, gap: 18 },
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
  heroCard: { borderRadius: 10, padding: 20, gap: 12, overflow: "hidden" },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  heroIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" },
  heroPeriod: { color: "#fff", fontSize: 12, fontWeight: "700" },
  heroLabel: { color: "rgba(255,255,255,0.78)", fontSize: 11, fontWeight: "800", letterSpacing: 1.2 },
  heroAmount: { fontSize: 31, fontWeight: "800", marginBottom: 8 },
  heroBreakdown: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.42)", paddingTop: 14, gap: 9 },
  heroDetail: { color: "#fff", fontSize: 12 },
  heroDownload: { backgroundColor: "#fff", minHeight: 44, borderRadius: 4, flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center", marginTop: 8 },
  heroDownloadText: { fontSize: 13, fontWeight: "700" },
  summaryCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 18, gap: 15 },
  accountOverview: { gap: 8 },
  accountDetailActions: { flexDirection: "row", alignItems: "center", gap: 4 },
  accountIconButton: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  noPayHero: { borderRadius: 8, padding: 20, gap: 10 },
  noPayIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  cardTitle: { fontSize: 16, fontWeight: "700" },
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
  payslipCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, padding: 16, gap: 12 },
  payslipHeader: { flexDirection: "row", alignItems: "center", gap: 12 },
  payslipText: { flex: 1, gap: 4 },
  netPay: { fontSize: 18, fontWeight: "800", marginTop: 4 },
  historyNet: { fontSize: 18, fontWeight: "800", marginTop: 7 },
  historyFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  accountHeading: { flexDirection: "row", alignItems: "center", gap: 9 },
  bankSummaryValue: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 7, flexShrink: 1 },
  bankActions: { flexDirection: "row", gap: 8 },
  bankAction: { flex: 1 },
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
