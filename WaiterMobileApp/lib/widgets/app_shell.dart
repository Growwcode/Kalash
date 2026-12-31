import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/config/app_config.dart';
import '../core/theme/app_theme.dart';
import '../providers/auth_provider.dart';
import '../providers/waiter_data_provider.dart';

class AppShell extends ConsumerStatefulWidget {
  final String currentLocation;
  final Widget child;

  const AppShell({
    super.key,
    required this.currentLocation,
    required this.child,
  });

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  final TextEditingController _searchCtrl = TextEditingController();
  StreamSubscription<ToastEvent>? _toastSub;

  @override
  void initState() {
    super.initState();
    _toastSub = ref
        .read(waiterDataProvider.notifier)
        .toastStream
        .listen((event) {
      if (!mounted) return;
      final bg = event.kind == 'error'
          ? AppColors.danger
          : event.kind == 'success'
              ? AppColors.success
              : AppColors.sidebarBg;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(event.message),
          backgroundColor: bg,
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 3),
        ),
      );
      if (event.navigateTo != null) {
        context.go(event.navigateTo!);
      }
    });
  }

  @override
  void dispose() {
    _toastSub?.cancel();
    _searchCtrl.dispose();
    super.dispose();
  }

  String _pageTitle(String loc) {
    switch (loc) {
      case '/my-orders':
        return 'My Orders';
      case '/active':
        return 'Active Orders';
      case '/scanner':
        return 'Scan';
      case '/bill-req':
        return 'Bills';
      case '/floor':
        return 'Areas & Tables';
      case '/kitchen':
        return 'Kitchen Status';
      case '/new-order':
        return 'New Order';
      case '/notifications':
        return 'Notifications';
      case '/profile':
        return 'My Shift / Profile';
      default:
        return 'Waiter';
    }
  }

  String _searchPlaceholder(String loc) {
    if (loc == '/my-orders' || loc == '/floor') {
      return 'Search tables or section…';
    }
    if (loc == '/new-order') return 'Search dishes or short code…';
    if (loc == '/bill-req') return 'Search table or bill…';
    if (loc == '/notifications') return 'Search notifications…';
    return 'Search orders, table, or item…';
  }

  void _navigate(String route) {
    _searchCtrl.clear();
    ref.read(waiterDataProvider.notifier).setSearchQuery('');
    context.go(route);
  }

  void _openMoreSheet(int offlineCount) {
    showModalBottomSheet<void>(
      context: context,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.grid_view_rounded),
                title: const Text('Areas & Tables'),
                selected: widget.currentLocation == '/floor',
                selectedColor: AppColors.primary,
                onTap: () {
                  Navigator.of(ctx).pop();
                  _navigate('/floor');
                },
              ),
              ListTile(
                leading: const Icon(Icons.local_fire_department_outlined),
                title: const Text('Kitchen Status'),
                selected: widget.currentLocation == '/kitchen',
                selectedColor: AppColors.primary,
                onTap: () {
                  Navigator.of(ctx).pop();
                  _navigate('/kitchen');
                },
              ),
              ListTile(
                leading: const Icon(Icons.person_outline),
                title: const Text('My Shift / Profile'),
                trailing: offlineCount > 0
                    ? CircleAvatar(
                        radius: 11,
                        backgroundColor: AppColors.primary,
                        child: Text(
                          '$offlineCount',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 11,
                          ),
                        ),
                      )
                    : null,
                selected: widget.currentLocation == '/profile',
                selectedColor: AppColors.primary,
                onTap: () {
                  Navigator.of(ctx).pop();
                  _navigate('/profile');
                },
              ),
              const Divider(),
              ListTile(
                leading: const Icon(Icons.logout, color: AppColors.danger),
                title: const Text(
                  'Sign Out',
                  style: TextStyle(color: AppColors.danger),
                ),
                onTap: () {
                  Navigator.of(ctx).pop();
                  ref.read(authProvider.notifier).logout();
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final data = ref.watch(waiterDataProvider);

    final pendingBillsCount = data.orders
        .where((o) => !['PAID', 'CANCELLED', 'DRAFT', 'HOLD'].contains(o.status))
        .length;
    final pendingCustomerOrdersCount =
        data.orders.where((o) => o.status == 'PENDING_WAITER').length;
    final alertCount = data.waiterCalls.length + pendingCustomerOrdersCount;
    final badgeNum = alertCount > 0 ? alertCount : data.notifications.length;

    return Scaffold(
      body: SafeArea(
        child: Column(
          children: [
            Container(
              color: AppColors.surface,
              padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
              decoration: const BoxDecoration(
                color: AppColors.surface,
                border: Border(bottom: BorderSide(color: AppColors.border)),
              ),
              child: Column(
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              AppConfig.brandTitle,
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 16,
                              ),
                            ),
                            Text(
                              _pageTitle(widget.currentLocation),
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: data.wsConnected
                              ? AppColors.successSoft
                              : AppColors.warningSoft,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              data.wsConnected ? Icons.wifi : Icons.wifi_off,
                              size: 13,
                              color: data.wsConnected
                                  ? AppColors.success
                                  : AppColors.warning,
                            ),
                            const SizedBox(width: 4),
                            Text(
                              data.wsConnected ? 'Live' : 'Poll',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w700,
                                color: data.wsConnected
                                    ? AppColors.success
                                    : AppColors.warning,
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 6),
                      Stack(
                        children: [
                          IconButton(
                            icon: Icon(
                              Icons.notifications_outlined,
                              color: widget.currentLocation == '/notifications'
                                  ? AppColors.primary
                                  : AppColors.text,
                            ),
                            onPressed: () => _navigate('/notifications'),
                          ),
                          if (badgeNum > 0)
                            Positioned(
                              right: 6,
                              top: 6,
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 5,
                                  vertical: 1,
                                ),
                                decoration: BoxDecoration(
                                  color: AppColors.primary,
                                  borderRadius: BorderRadius.circular(999),
                                ),
                                child: Text(
                                  '$badgeNum',
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 10,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                  if (auth.branches.length > 1) ...[
                    const SizedBox(height: 8),
                    DropdownButtonFormField<String>(
                      initialValue: auth.activeBranchId.isEmpty
                          ? null
                          : auth.activeBranchId,
                      isExpanded: true,
                      items: auth.branches
                          .map(
                            (b) => DropdownMenuItem(
                              value: b.id,
                              child: Text('${b.name} (${b.code})'),
                            ),
                          )
                          .toList(),
                      onChanged: (val) {
                        if (val != null) {
                          ref.read(authProvider.notifier).setActiveBranchId(val);
                        }
                      },
                    ),
                  ],
                  const SizedBox(height: 8),
                  TextField(
                    controller: _searchCtrl,
                    onChanged: (val) => ref
                        .read(waiterDataProvider.notifier)
                        .setSearchQuery(val),
                    decoration: InputDecoration(
                      hintText: _searchPlaceholder(widget.currentLocation),
                      prefixIcon: const Icon(Icons.search, size: 18),
                      suffixIcon: data.searchQuery.isNotEmpty
                          ? IconButton(
                              icon: const Icon(Icons.close, size: 16),
                              onPressed: () {
                                _searchCtrl.clear();
                                ref
                                    .read(waiterDataProvider.notifier)
                                    .setSearchQuery('');
                              },
                            )
                          : null,
                    ),
                  ),
                ],
              ),
            ),
            if (data.offlineQueue.isNotEmpty)
              Container(
                width: double.infinity,
                color: AppColors.warningSoft,
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${data.offlineQueue.length} order command(s) queued offline — NOT yet visible to kitchen staff.',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: AppColors.tableKotText,
                        ),
                      ),
                    ),
                    const SizedBox(width: 8),
                    ElevatedButton(
                      onPressed: () => ref
                          .read(waiterDataProvider.notifier)
                          .flushOfflineQueue(),
                      child: const Text('Retry Sync'),
                    ),
                  ],
                ),
              ),
            Expanded(child: widget.child),
          ],
        ),
      ),
      bottomNavigationBar: Container(
        decoration: const BoxDecoration(
          color: AppColors.surface,
          border: Border(top: BorderSide(color: AppColors.border)),
        ),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 62,
            child: Row(
              children: [
                _BottomNavBtn(
                  icon: Icons.table_restaurant_outlined,
                  label: 'My Orders',
                  active: widget.currentLocation == '/my-orders',
                  onTap: () => _navigate('/my-orders'),
                ),
                _BottomNavBtn(
                  icon: Icons.assignment_outlined,
                  label: 'Active',
                  badge: pendingCustomerOrdersCount,
                  active: widget.currentLocation == '/active',
                  onTap: () => _navigate('/active'),
                ),
                Expanded(
                  child: InkWell(
                    onTap: () => _navigate('/scanner'),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 42,
                          height: 42,
                          decoration: BoxDecoration(
                            color: widget.currentLocation == '/scanner'
                                ? AppColors.primaryHover
                                : AppColors.primary,
                            shape: BoxShape.circle,
                            boxShadow: [
                              BoxShadow(
                                color: AppColors.primary.withValues(alpha: 0.35),
                                blurRadius: 8,
                                offset: const Offset(0, 2),
                              ),
                            ],
                          ),
                          child: const Icon(
                            Icons.qr_code_scanner,
                            color: Colors.white,
                            size: 20,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                _BottomNavBtn(
                  icon: Icons.receipt_long_outlined,
                  label: 'Bills',
                  badge: pendingBillsCount,
                  active: widget.currentLocation == '/bill-req',
                  onTap: () => _navigate('/bill-req'),
                ),
                _BottomNavBtn(
                  icon: Icons.menu,
                  label: 'More',
                  badge: data.offlineQueue.length,
                  active: ['/floor', '/kitchen', '/profile']
                      .contains(widget.currentLocation),
                  onTap: () => _openMoreSheet(data.offlineQueue.length),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _BottomNavBtn extends StatelessWidget {
  final IconData icon;
  final String label;
  final int badge;
  final bool active;
  final VoidCallback onTap;

  const _BottomNavBtn({
    required this.icon,
    required this.label,
    this.badge = 0,
    required this.active,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final color = active ? AppColors.primary : AppColors.textMuted;
    return Expanded(
      child: InkWell(
        onTap: onTap,
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(icon, size: 21, color: color),
                if (badge > 0)
                  Positioned(
                    right: -8,
                    top: -4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 4,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.primary,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        '$badge',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 9.5,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
