import React from 'react';
// Keep the browser bundle small by loading only these generated Fluent icon chunks.
import { MailColor } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-0';
import { InfoRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-12';
import { EyeOffRegular, EyeRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-15';
import { ShieldCheckmarkColor } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-21';
import { SettingsColor, SettingsRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-4';
import { FingerprintRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-23';
import { CheckmarkRegular, ChevronDownRegular, ChevronRightRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-24';
import { DismissRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-28';
import { WeatherMoonRegular, WeatherSunnyLowColor } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-11';
import { ArrowDownloadRegular, ArrowEnterRegular, ArrowExitRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-21';
import { CheckmarkCircleColor } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-24';
import { AlertColor } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-9';
import { BriefcaseColor, BriefcaseRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-7';
import { BuildingGovernmentColor, BuildingGovernmentRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-26';
import { CalendarClockColor, CalendarClockRegular, CalendarColor, CalendarRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-0';
import { ChevronLeftRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-24';
import { ClockColor, ClockRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-18';
import { DocumentColor, DocumentRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-3';
import { HomeColor, HomeRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-25';
import { LocationRegular, LocationRippleColor, LocationRippleRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-18';
import { PersonColor, PersonKeyRegular, PersonRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-6';
import { PanelLeftContractRegular, TrophyColor, TrophyRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-28';
import { PeopleColor, PeopleListColor, PeopleListRegular, PeopleRegular, QrCodeRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-27';
import { TextBulletListSquareColor } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-22';
import { VaultColor, VaultRegular } from '../../../node_modules/@fluentui/react-icons/lib/icons/chunk-19';

const ALLIANCE_NAVY = '#2B3A8D';
const ICONS = {
  sun: WeatherSunnyLowColor,
  moon: WeatherMoonRegular,
  'shield-check': ShieldCheckmarkColor,
  mail: MailColor,
  'chevron-down': ChevronDownRegular,
  eye: EyeRegular,
  'eye-off': EyeOffRegular,
  fingerprint: FingerprintRegular,
  close: DismissRegular,
  check: CheckmarkRegular,
  'check-in': ArrowEnterRegular,
  'check-out': ArrowExitRegular,
  'checked-in': CheckmarkCircleColor,
  home: HomeColor,
  attendance: ClockColor,
  leave: CalendarColor,
  profile: PersonColor,
  'account-key': PersonKeyRegular,
  history: PeopleListColor,
  promotion: TrophyColor,
  shift: CalendarClockColor,
  payroll: VaultColor,
  field: LocationRippleColor,
  location: LocationRegular,
  qr: QrCodeRegular,
  finance: BuildingGovernmentColor,
  documents: DocumentColor,
  downloads: ArrowDownloadRegular,
  work: BriefcaseColor,
  people: PeopleColor,
  menu: TextBulletListSquareColor,
  info: InfoRegular,
  'menu-close': PanelLeftContractRegular,
  notifications: AlertColor,
  logout: ArrowExitRegular,
  'chevron-left': ChevronLeftRegular,
  'chevron-right': ChevronRightRegular,
  settings: SettingsColor,
} as const;

const NAV_REGULAR_ICONS = {
  home: HomeRegular,
  attendance: ClockRegular,
  leave: CalendarRegular,
  profile: PersonRegular,
  history: PeopleListRegular,
  promotion: TrophyRegular,
  shift: CalendarClockRegular,
  payroll: VaultRegular,
  field: LocationRippleRegular,
  finance: BuildingGovernmentRegular,
  documents: DocumentRegular,
  work: BriefcaseRegular,
  people: PeopleRegular,
  settings: SettingsRegular,
} as const;

const MULTICOLOR_ICONS = new Set<IconName>([
  'sun', 'mail', 'shield-check', 'home', 'attendance', 'leave', 'profile', 'history',
  'promotion', 'shift', 'payroll', 'field', 'finance', 'documents',
  'work', 'people', 'menu', 'notifications', 'settings', 'checked-in',
]);

type IconName = keyof typeof ICONS;
interface Props { name: IconName; size?: number; color?: string; active?: boolean }

/** Fluent React SVG icons for the Expo web preview. */
export function FluentSystemIcon({ name, size = 20, color = ALLIANCE_NAVY, active }: Props) {
  const isNavigationIcon = active !== undefined && name in NAV_REGULAR_ICONS;
  const Icon = isNavigationIcon && !active
    ? NAV_REGULAR_ICONS[name as keyof typeof NAV_REGULAR_ICONS]
    : ICONS[name];
  const isMulticolor = isNavigationIcon ? active === true : MULTICOLOR_ICONS.has(name);
  if (!Icon) {
    // Some native-only destinations have no generated Web icon in this map.
    // Keep the control usable instead of crashing the whole web screen.
    return <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden><circle cx="10" cy="10" r="7" stroke={color} strokeWidth="1.5" /></svg>;
  }
  return <Icon width={size} height={size} {...(!isMulticolor ? { primaryFill: color } : {})} aria-hidden />;
}
