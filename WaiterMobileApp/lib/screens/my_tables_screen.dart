import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../providers/auth_provider.dart';
import '../providers/waiter_data_provider.dart';
import '../widgets/waiter_tables_board.dart';

class MyTablesScreen extends ConsumerWidget {
  const MyTablesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final data = ref.watch(waiterDataProvider);
    final user = auth.user;
    final q = data.searchQuery.trim().toLowerCase();

    final myTables = data.tables.where((t) {
      final assignedOk = t.assignedWaiterId == null ||
          t.assignedWaiterId!.isEmpty ||
          t.assignedWaiterId == user?.id ||
          user?.activeRole != 'WAITER';
      if (!assignedOk) return false;
      if (q.isEmpty) return true;
      return t.tableNumber.toLowerCase().contains(q) ||
          t.sectionName.toLowerCase().contains(q) ||
          t.status.toLowerCase().contains(q);
    }).toList();

    return RefreshIndicator(
      onRefresh: () => ref.read(waiterDataProvider.notifier).loadData(),
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          WaiterTablesBoard(
            tables: myTables,
            orders: data.orders,
            onSelectTable: (tableId, existingOrder, chairs) {
              ref.read(waiterDataProvider.notifier).selectTableForOrder(
                    tableId: tableId,
                    existingOrder: existingOrder,
                    chairNumbers: chairs,
                  );
              context.go('/new-order');
            },
          ),
        ],
      ),
    );
  }
}
