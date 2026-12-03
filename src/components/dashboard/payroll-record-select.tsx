"use client";

import { useEffect, useState } from "react";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  listPayrollRuns,
  searchEmployeeFinancePayrollOptions,
  searchPayrollEmployees,
  type AdminRecord,
} from "@/lib/admin-api";
import { prettify, readString, rowId } from "./talent-visuals";

type Option = { value: string; label: string };

function employeeLabel(row: AdminRecord) {
  const name =
    readString(row, ["full_name", "fullName"], "") ||
    [row.first_name ?? row.firstName, row.last_name ?? row.lastName].filter(Boolean).join(" ");
  return (
    [name, readString(row, ["employee_no", "employeeNo"], "")].filter(Boolean).join(" · ") ||
    `Employee ${rowId(row)}`
  );
}

export function payrollRunOption(row: AdminRecord): Option {
  return {
    value: rowId(row),
    label: [
      readString(row, ["run_no", "runNo", "name"], `Run ${rowId(row)}`),
      readString(row, ["payrollPeriodName", "periodName", "period_name"], ""),
      prettify(readString(row, ["runType", "run_type", "status"], "")),
    ]
      .filter(Boolean)
      .join(" · "),
  };
}

export function PayrollRecordSelect({
  kind,
  label,
  value,
  onChange,
  getToken,
  paidOnly = false,
}: {
  kind: "employee" | "run" | "finance-run" | "finance-period";
  label: string;
  value: string;
  onChange: (value: string) => void;
  getToken: () => string;
  paidOnly?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [choices, setChoices] = useState<Option[]>([]);
  const [selected, setSelected] = useState<Option>();
  const [failed, setFailed] = useState(false);
  const term = useDebouncedValue(search, 250);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let current = true;
    const query = { page: 1, limit: 50, search: term.trim() || undefined };
    let request: Promise<AdminRecord[]>;
    if (kind === "employee") request = searchPayrollEmployees(token, term);
    else if (kind === "finance-period" || kind === "finance-run") {
      request = searchEmployeeFinancePayrollOptions(
        token,
        kind === "finance-period" ? "periods" : "runs",
        term,
      );
    } else if (paidOnly) {
      request = Promise.all(
        ["PAID", "CLOSED"].map((status) => listPayrollRuns(token, { ...query, status })),
      ).then((results) => results.flatMap((result) => result.rows));
    } else request = listPayrollRuns(token, query).then((result) => result.rows);
    request
      .then((rows) => {
        if (!current) return;
        setFailed(false);
        setChoices(
          rows.map((row) => {
            if (kind === "employee") return { value: rowId(row), label: employeeLabel(row) };
            if (kind === "finance-period") return { value: rowId(row), label: String(row.label) };
            return payrollRunOption(row);
          }),
        );
      })
      .catch(() => {
        if (current) {
          setChoices([]);
          setFailed(true);
        }
      });
    return () => {
      current = false;
    };
  }, [getToken, kind, paidOnly, term]);

  const options = [...choices];
  if (value && !options.some((choice) => choice.value === value)) {
    options.push(selected?.value === value ? selected : { value, label: `${label} ${value}` });
  }
  return (
    <div>
      <SearchableSelect
        ariaLabel={label}
        value={value}
        onSearch={setSearch}
        onChange={(id) => {
          setSelected(choices.find((choice) => choice.value === id));
          onChange(id);
        }}
        options={options}
      />
      {failed && (
        <p className="text-xs text-destructive">Could not load records. Try searching again.</p>
      )}
    </div>
  );
}
