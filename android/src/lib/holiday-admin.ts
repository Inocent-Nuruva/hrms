export const HOLIDAY_COUNTRIES = [
  { code: 'TZ', name: 'Tanzania' },
  { code: 'KE', name: 'Kenya' },
  { code: 'UG', name: 'Uganda' },
  { code: 'RW', name: 'Rwanda' },
  { code: 'BI', name: 'Burundi' },
  { code: 'CD', name: 'DR Congo' },
  { code: 'ZM', name: 'Zambia' },
  { code: 'MW', name: 'Malawi' },
  { code: 'MZ', name: 'Mozambique' },
  { code: 'ET', name: 'Ethiopia' },
  { code: 'SS', name: 'South Sudan' },
] as const;

export type HolidayCountry = (typeof HOLIDAY_COUNTRIES)[number]['code'];

export type CatalogHoliday = {
  name: string;
  holiday_date: string;
  type: 'PUBLIC' | 'RELIGIOUS';
  is_provisional: boolean;
  status: 'new' | 'exists' | 'moved';
  existing: { id: number; name: string; holiday_date: string } | null;
};

export type HolidayCatalog = {
  country: HolidayCountry;
  country_name: string;
  year: number;
  source: 'google' | 'offline';
  warning: string | null;
  holidays: CatalogHoliday[];
  not_in_source: Array<{ id: number; name: string; holiday_date: string }>;
};

export type HolidayAutoLoad = {
  enabled: boolean;
  country: HolidayCountry | null;
  next_load_on: string | null;
  last_loaded_year: number | null;
  last_loaded_at: string | null;
  last_checked_at: string | null;
  last_result: Record<string, unknown> | null;
};
