import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../models/order_models.dart';
import '../providers/waiter_data_provider.dart';
import '../widgets/waiter_orders_board.dart';

class ActiveOrdersScreen extends ConsumerWidget {
  const ActiveOrdersScreen({super.key});

  List<OrderDto> _filterOrders(List<OrderDto> orders, String q) {
    if (q.isEmpty) return orders;
    return orders.where((o) {
      return o.orderNumber.toLowerCase().contains(q) ||
          (o.tableNumber ?? '').toLowerCase().contains(q) ||
          o.status.toLowerCase().contains(q) ||
          o.items.any((it) => it.nameSnapshot.toLowerCase().contains(q));
    }).toList();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(waiterDataProvider);
    final notifier = ref.read(waiterDataProvider.notifier);
    final filtered = _filterOrders(data.orders, data.searchQuery.trim().toLowerCase());

    return RefreshIndicator(
      onRefresh: () => notifier.loadData(),
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          WaiterOrdersBoard(
            mode: 'active',
            orders: filtered,
            tables: data.tables,
            onAddItems: (o) {
              notifier.selectTableForOrder(
                tableId: o.tableId ?? '',
                existingOrder: o,
                chairNumbers: o.chairNumbers,
              );
              context.go('/new-order');
            },
            onSendDraft: (o) => notifier.sendDraftOrder(o.id),
            onAcceptToKitchen: notifier.acceptToKitchen,
            onMarkServed: (o) => notifier.markServed(o.id),
            onTransfer: (o, tid) => notifier.transferTable(o.id, tid),
            onRequestBill: (o) => notifier.requestBill(o.id),
            onRequestCancel: (o) => notifier.requestCancel(o.id),
          ),
        ],
      ),
    );
  }
}
