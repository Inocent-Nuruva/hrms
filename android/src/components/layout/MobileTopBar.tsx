import React from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePathname, useRouter } from 'expo-router';
import { ButtonV1 as FluentButtonV1 } from '@fluentui-react-native/button';
import { Menu } from 'lucide-react-native';

import { COLORS } from '../../lib/config';
import type { ProfileCardArtworkId } from '../../lib/profile-card-background';
import { TouchableScale } from '../ui/touchable-scale';
import { ProfileCardDoodles } from '../ui/profile-card-doodles';
import type { UseAuthReturn } from '../../hooks/useAuth';
import { useNotifications } from '../../hooks/useNotifications';
import { useThemePreference } from '../../hooks/useThemePreference';
import { useAppAccent } from '../../hooks/useAppAccent';
import { Text } from '../ui/text';
import { FluentText } from '../ui/fluent-text';
import { FluentSystemIcon } from '../ui/fluent-system-icon';
import type { TextStyle } from 'react-native';

interface Props {
  auth: UseAuthReturn;
  subtitle?: string;
  title?: string;
  titleWeight?: TextStyle['fontWeight'];
  variant?: 'dashboard' | 'compact' | 'centered';
  showBackButton?: boolean;
  onBackPress?: () => void;
  menuPresentation?: 'drawer' | 'dropdown';
  neutralBackground?: boolean;
  hideDivider?: boolean;
  dashboardAppearance?: {
    backgroundColor: string;
    foregroundColor: string;
    artwork: ProfileCardArtworkId;
    onLight: boolean;
  };
}

export function MobileTopBar({
  auth,
  title,
  titleWeight,
  showBackButton = false,
  onBackPress,
  menuPresentation = 'drawer',
  hideDivider = false,
  dashboardAppearance,
}: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const { isDark, toggleTheme } = useThemePreference();
  const notifications = useNotifications();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const [slideAnim] = React.useState(() => new Animated.Value(-400));

  const drawerWidth = React.useMemo(() => Math.min(Math.max(screenWidth * 0.82, 288), 360, screenWidth - 24), [screenWidth]);

  const openMenu = () => {
    if (menuPresentation === 'drawer') {
      setMenuOpen(true);
      slideAnim.setValue(-drawerWidth);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else {
      setMenuOpen(true);
    }
  };

  const closeMenu = () => {
    if (menuPresentation === 'drawer') {
      Animated.timing(slideAnim, {
        toValue: -drawerWidth,
        duration: 220,
        easing: Easing.in(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setMenuOpen(false);
      });
    } else {
      setMenuOpen(false);
    }
  };

  const employeeName =
    auth.user?.fullName ||
    [auth.employee?.first_name, auth.employee?.last_name].filter(Boolean).join(' ') ||
    'Employee';

  const drawerItems: Array<{ label: string; route: string; icon: React.ComponentProps<typeof FluentSystemIcon>['name'] }> = [
    { label: 'Home', route: '/', icon: 'home' },
    { label: 'Notifications', route: '/notifications', icon: 'notifications' },
    { label: 'Attendance history', route: '/attendance/history', icon: 'history' },
    { label: 'Profile', route: '/profile', icon: 'profile' },
    { label: 'Promotions', route: '/promotions', icon: 'promotion' },
    { label: 'Shift', route: '/shift', icon: 'shift' },
    { label: 'My KPIs', route: '/kpi', icon: 'work' },
    { label: 'Leave approvals', route: '/leave-approvals', icon: 'leave' },
    { label: 'My Scorecards', route: '/scorecards', icon: 'documents' },
    { label: 'My Evaluations', route: '/evaluations', icon: 'work' },
    { label: 'Field work', route: '/field', icon: 'field' },
    { label: 'My location', route: '/my-location', icon: 'field' },
    { label: 'Finance', route: '/finance', icon: 'finance' },
    { label: 'Daily activities', route: '/activities', icon: 'work' },
    { label: 'Documents', route: '/documents', icon: 'documents' },
    { label: 'Downloads', route: '/downloads', icon: 'downloads' },
    { label: 'HR operations', route: '/hr-operations', icon: 'work' },
    { label: 'Employee access', route: '/employee-access', icon: 'profile' },
    { label: 'Holiday administration', route: '/holiday-admin', icon: 'leave' },
  ];

  const headerTitle = title || employeeName;
  const barBackground = dashboardAppearance?.backgroundColor ?? (isDark ? COLORS.surfaceDark : COLORS.surface);
  const headerForeground = dashboardAppearance?.foregroundColor ?? (isDark ? COLORS.onSurfaceDark : COLORS.onSurface);
  const dividerColor = isDark ? COLORS.outlineDark : COLORS.outline;
  const actionIconColor = headerForeground;

  return (
    <>
      <SafeAreaView
        edges={['top']}
        style={{ backgroundColor: barBackground, borderBottomWidth: hideDivider ? 0 : StyleSheet.hairlineWidth, borderBottomColor: dividerColor }}
      >
        <View style={styles.appBar}>
          {dashboardAppearance ? (
            <View pointerEvents="none" style={styles.appBarArtwork}>
              <ProfileCardDoodles artwork={dashboardAppearance.artwork} onLight={dashboardAppearance.onLight} />
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showBackButton ? 'Go back' : 'Open menu'}
            onPress={showBackButton ? (onBackPress ?? (() => router.back())) : openMenu}
            style={styles.appBarAction}
          >
            {showBackButton
              ? <FluentSystemIcon name="chevron-left" size={24} color={actionIconColor} />
              : <Menu size={26} color={actionIconColor} strokeWidth={2.5} />}
          </Pressable>
          <FluentText numberOfLines={1} style={[styles.appBarTitle, { color: headerForeground }, titleWeight ? { fontWeight: titleWeight } : null]}>{headerTitle}</FluentText>
          <View style={styles.topRightActions}>
            <FluentButtonV1 appearance="subtle" accessibilityLabel={isDark ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme} style={styles.appBarAction}>
              <FluentSystemIcon name={isDark ? 'sun' : 'moon'} size={20} color={actionIconColor} />
            </FluentButtonV1>
            <View>
              <FluentButtonV1 appearance="subtle" accessibilityLabel={notifications.unreadCount ? `Notifications, ${notifications.unreadCount} unread` : 'Notifications'} onClick={() => router.navigate('/notifications' as never)} style={styles.appBarAction}>
                <FluentSystemIcon name="notifications" size={22} color={actionIconColor} />
              </FluentButtonV1>
              {notifications.unreadCount ? (
                <View pointerEvents="none" style={styles.notificationBadge}>
                  <Text style={styles.notificationBadgeText}>{notifications.unreadCount > 99 ? '99+' : notifications.unreadCount}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </SafeAreaView>

      <Modal visible={menuOpen} transparent animationType="none" onRequestClose={closeMenu}>
        <View style={menuPresentation === 'dropdown' ? styles.dropdownOverlay : styles.drawerOverlay}>
          {menuPresentation === 'dropdown' ? <Pressable style={styles.drawerBackdrop} onPress={closeMenu} /> : null}
          {menuPresentation === 'drawer' ? (
            <>
              <Animated.View style={[styles.drawerPanel, {
                backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface,
                width: drawerWidth,
                paddingTop: Math.max(insets.top, 24) + 12,
                borderTopRightRadius: 0,
                borderBottomRightRadius: 0,
                transform: [{ translateX: slideAnim }],
              }]}>
                <MenuContent
                  closeMenu={closeMenu}
                  drawerItems={drawerItems}
                  pathname={pathname}
                  auth={auth}
                  isDark={isDark}
                  unreadCount={notifications.unreadCount}
                  router={router}
                />
              </Animated.View>
              <Pressable style={styles.drawerBackdrop} onPress={closeMenu} />
            </>
          ) : (
            <View style={[styles.dropdownPanel, { backgroundColor: isDark ? COLORS.surfaceDark : COLORS.surface }]}>
              <MenuContent
                closeMenu={closeMenu}
                drawerItems={drawerItems}
                pathname={pathname}
                auth={auth}
                isDark={isDark}
                unreadCount={notifications.unreadCount}
                router={router}
              />
            </View>
          )}
        </View>
      </Modal>

    </>
  );
}

const styles = StyleSheet.create({
  appBar: {
    minHeight: 56,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    overflow: 'visible',
  },
  appBarArtwork: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    width: '60%',
    opacity: 0.65,
  },
  appBarAction: {
    width: 40,
    minWidth: 40,
    height: 40,
    minHeight: 40,
    paddingHorizontal: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appBarTitle: {
    flex: 1,
    minWidth: 0,
    fontSize: 18,
    fontWeight: '700',
  },
  topRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  notificationBadge: {
    position: 'absolute',
    top: 1,
    right: 1,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notificationBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '800',
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  dropdownOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.24)',
  },
  drawerPanel: {
    paddingHorizontal: 12,
    paddingBottom: 14,
  },
  drawerBackdrop: {
    flex: 1,
  },
  drawerList: { flex: 1 },
  dropdownPanel: {
    position: 'absolute',
    top: 74,
    left: 16,
    width: 272,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 18,
    borderRadius: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 12,
    elevation: 5,
  },
  notificationsPanel: {
    position: 'absolute',
    top: 74,
    right: 16,
    width: 300,
    maxHeight: 360,
    paddingTop: 18,
    paddingHorizontal: 16,
    paddingBottom: 18,
    borderRadius: 8,
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowOffset: { width: 0, height: 10 },
    shadowRadius: 12,
    elevation: 5,
  },
  drawerAccount: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 12, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  drawerAvatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  drawerAvatarText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  drawerAccountCopy: { flex: 1, minWidth: 0 },
  drawerAccountName: { fontSize: 14, fontWeight: '700' },
  drawerAccountEmail: { fontSize: 11, marginTop: 3 },
  drawerSection: {
    marginTop: 22,
    marginBottom: 8,
    paddingHorizontal: 14,
    fontSize: 12,
    fontWeight: '600',
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 14,
    paddingVertical: 5,
    marginBottom: 1,
    borderRadius: 6,
  },
  drawerItemMarker: { width: 3, height: 22, borderRadius: 2, marginLeft: -14, marginRight: -4 },
  drawerItemText: {
    fontSize: 14,
    fontWeight: '400',
  },
  drawerNotificationBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    marginLeft: 'auto',
  },
  drawerItemTextActive: { fontWeight: '700' },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: '400',
  },
  markAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  notificationList: {
    gap: 10,
  },
  notificationItem: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  notificationTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 4,
  },
  notificationBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  emptyNotifications: {
    paddingVertical: 16,
  },
});

function MenuContent({
  closeMenu,
  drawerItems,
  pathname,
  auth,
  isDark,
  unreadCount,
  router,
}: {
  closeMenu: () => void;
  drawerItems: Array<{ label: string; route: string; icon: React.ComponentProps<typeof FluentSystemIcon>['name'] }>;
  pathname: string;
  auth: UseAuthReturn;
  isDark: boolean;
  unreadCount: number;
  router: ReturnType<typeof useRouter>;
}) {
  const appAccent = useAppAccent();
  const primaryTextColor = isDark ? COLORS.onSurfaceDark : COLORS.onSurface;
  const mutedTextColor = isDark ? COLORS.onSurfaceVariantDark : COLORS.onSurfaceVariant;
  const groups = [
    { title: 'Workspace', labels: ['Home', 'Notifications', 'Profile', 'Attendance history'] },
    { title: 'My work', labels: ['Shift', 'Field work', 'My location', 'Promotions', ...(auth.user?.permissions?.includes('leave_requests:approve') ? ['Leave approvals'] : [])] },
    { title: 'Performance', labels: ['My KPIs', 'Daily activities', 'My Scorecards', 'My Evaluations'] },
    { title: 'Records', labels: ['Finance', 'Documents', 'Downloads'] },
    { title: 'Administration', labels: [...(auth.user?.permissions?.some((permission) => ['payroll:ob-prepare', 'payroll:ob-review', 'payroll:ob-approve', 'payroll:accounting', 'payroll:runs-approve', 'payroll:workflow-manage', 'payroll:payments-confirm', 'external_workers:read', 'employment_classification:reports', 'employee_import:preview', 'attendance_summaries:read'].includes(permission)) || ['attendance_devices:read', 'access_control_sync:execute'].every((permission) => auth.user?.permissions?.includes(permission)) ? ['HR operations'] : []), ...(['employees:read', 'company_users:read'].every((permission) => auth.user?.permissions?.includes(permission)) ? ['Employee access'] : []), ...(auth.user?.permissions?.some((permission) => ['holidays:create', 'attendance_holidays:create'].includes(permission)) ? ['Holiday administration'] : [])] },
  ];
  return (
    <>
      <View style={[styles.drawerAccount, { borderBottomColor: isDark ? COLORS.outlineDark : COLORS.outline }]}>
        <View style={[styles.drawerAvatar, { backgroundColor: appAccent }]}>
          <Text style={styles.drawerAvatarText}>{(auth.user?.fullName || 'Employee').split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</Text>
        </View>
        <View style={styles.drawerAccountCopy}>
          <FluentText numberOfLines={1} style={[styles.drawerAccountName, { color: primaryTextColor }]}>{auth.user?.fullName || 'Employee'}</FluentText>
          <FluentText numberOfLines={1} style={[styles.drawerAccountEmail, { color: mutedTextColor }]}>{auth.user?.email || 'Umoja HRMS account'}</FluentText>
        </View>
      </View>

      <ScrollView style={styles.drawerList} showsVerticalScrollIndicator={false}>
        {groups.filter((group) => group.labels.length > 0).map((group) => (
          <React.Fragment key={group.title}>
            <FluentText style={[styles.drawerSection, { color: mutedTextColor }]}>{group.title}</FluentText>
            {group.labels.map((label) => {
              const item = drawerItems.find((candidate) => candidate.label === label);
              if (!item) return null;
          const active = pathnameMatches(pathname, item.route);
          return (
            <TouchableScale
              key={item.label}
              style={[styles.drawerItem, active ? { backgroundColor: isDark ? '#243044' : '#f1f1f1' } : null]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => {
                closeMenu();
                router.navigate(item.route as never);
              }}
              pressedScale={0.98}
            >
              <View style={[styles.drawerItemMarker, { backgroundColor: active ? appAccent : 'transparent' }]} />
              <FluentSystemIcon
                name={item.icon}
                active={active}
                size={24}
                color={active ? appAccent : mutedTextColor}
              />
              <FluentText numberOfLines={1} style={[
                styles.drawerItemText,
                { color: active ? primaryTextColor : mutedTextColor },
                active && styles.drawerItemTextActive,
              ]}>{item.label}</FluentText>
              {item.label === 'Notifications' && unreadCount > 0 ? (
                <View style={styles.drawerNotificationBadge}>
                  <Text style={styles.notificationBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                </View>
              ) : null}
            </TouchableScale>
          );
            })}
          </React.Fragment>
        ))}
      </ScrollView>

      <TouchableScale
        style={styles.logoutButton}
        onPress={() => {
          closeMenu();
          void auth.logout();
        }}
        pressedScale={0.98}
      >
        <FluentSystemIcon name="logout" size={20} color={appAccent} />
        <Text style={[styles.logoutText, { color: appAccent }]}>{auth.biometricEnabled ? 'Lock app' : 'Logout'}</Text>
      </TouchableScale>
    </>
  );
}

function pathnameMatches(pathname: string, route: string) {
  if (route === '/') return pathname === '/';
  return pathname === route || pathname.startsWith(`${route}/`);
}
