import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../providers/auth_provider.dart';
import '../screens/active_orders_screen.dart';
import '../screens/bill_request_screen.dart';
import '../screens/floor_plan_screen.dart';
import '../screens/kitchen_status_screen.dart';
import '../screens/login_screen.dart';
import '../screens/my_tables_screen.dart';
import '../screens/new_order_screen.dart';
import '../screens/notifications_screen.dart';
import '../screens/scanner_screen.dart';
import '../screens/shift_profile_screen.dart';
import '../widgets/app_shell.dart';

final routerProvider = Provider<GoRouter>((ref) {
  final auth = ref.watch(authProvider);

  return GoRouter(
    initialLocation: '/my-orders',
    redirect: (context, state) {
      if (auth.loading) return null;
      final loggedIn = auth.user != null;
      final isLogin = state.matchedLocation == '/login';

      if (!loggedIn && !isLogin) return '/login';
      if (loggedIn && isLogin) return '/my-orders';
      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginScreen(),
      ),
      ShellRoute(
        builder: (context, state, child) {
          if (auth.loading) {
            return const Scaffold(
              body: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    CircularProgressIndicator(),
                    SizedBox(height: 12),
                    Text('Loading Waiter Terminal...'),
                  ],
                ),
              ),
            );
          }
          return AppShell(
            currentLocation: state.matchedLocation,
            child: child,
          );
        },
        routes: [
          GoRoute(
            path: '/my-orders',
            builder: (_, _) => const MyTablesScreen(),
          ),
          GoRoute(
            path: '/active',
            builder: (_, _) => const ActiveOrdersScreen(),
          ),
          GoRoute(
            path: '/scanner',
            builder: (_, _) => const ScannerScreen(),
          ),
          GoRoute(
            path: '/bill-req',
            builder: (_, _) => const BillRequestScreen(),
          ),
          GoRoute(
            path: '/floor',
            builder: (_, _) => const FloorPlanScreen(),
          ),
          GoRoute(
            path: '/kitchen',
            builder: (_, _) => const KitchenStatusScreen(),
          ),
          GoRoute(
            path: '/new-order',
            builder: (_, _) => const NewOrderScreen(),
          ),
          GoRoute(
            path: '/notifications',
            builder: (_, _) => const NotificationsScreen(),
          ),
          GoRoute(
            path: '/profile',
            builder: (_, _) => const ShiftProfileScreen(),
          ),
        ],
      ),
    ],
  );
});
