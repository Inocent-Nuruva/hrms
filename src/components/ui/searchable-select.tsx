"use client";

import { useState } from "react";
import { Combobox, Option } from "@fluentui/react-components";
import type { FluentSelectOption } from "./fluent-select";

export function SearchableSelect({
  ariaLabel,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  onSearch,
  className,
}: {
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  options: FluentSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  onSearch?: (query: string) => void;
  className?: string;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const selected = options.find((option) => option.value === value && value);
  const search = query?.trim().toLocaleLowerCase() ?? "";
  const matches = options.filter((option) => option.label.toLocaleLowerCase().includes(search));

  return (
    <Combobox
      aria-label={ariaLabel}
      className={`!w-full !min-w-0 ${className ?? ""}`}
      disabled={disabled}
      inlinePopup
      placeholder={placeholder ?? `Search ${ariaLabel.toLocaleLowerCase()}`}
      value={query ?? selected?.label ?? ""}
      selectedOptions={selected ? [selected.value] : []}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => {
        setQuery(event.currentTarget.value);
        onSearch?.(event.currentTarget.value);
        if (value) onChange("");
      }}
      onOpenChange={(_, data) => {
        if (!data.open) setQuery(null);
      }}
      onOptionSelect={(_, data) => {
        setQuery(null);
        onSearch?.("");
        onChange(data.optionValue ?? "");
      }}
      listbox={{ className: "max-h-60 overflow-y-auto" }}
    >
      {matches.map((option) => (
        <Option
          key={option.value}
          value={option.value}
          text={option.label}
          disabled={option.disabled}
        >
          {option.label}
        </Option>
      ))}
      {matches.length === 0 && (
        <Option disabled value="__no_results">
          No matching records
        </Option>
      )}
    </Combobox>
  );
}
