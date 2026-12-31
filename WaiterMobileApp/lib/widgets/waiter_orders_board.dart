import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/order_models.dart';
import '../models/table_models.dart';
import 'status_badge.dart';

class _TableOrderGroup {
  final String key;
  final String tableNumber;
  final String sectionName;
  final bool isTable;
  final List<OrderDto> orders;
  int totalMinor;
  final String currency;

  _TableOrderGroup({
    required this.key,
    required this.tableNumber,
    required this.sectionName,
    required this.isTable,
    required this.orders,
    required this.totalMinor,
    required this.currency,
  });
}

class WaiterOrdersBoard extends StatelessWidget {
  final String mode; // 'active' | 'kitchen' | 'ready' | 'bill-req'
  final List<OrderDto> orders;
  final List<DiningTableDto> tables;
  final void Function(OrderDto order) onAddItems;
  final Future<void> Function(OrderDto order) onSendDraft;
  final Future<void> Function(OrderDto order) onAcceptToKitchen;
  final Future<void> Function(OrderDto order) onMarkServed;
  final Future<void> Function(OrderDto order, String targetTableId) onTransfer;
  final Future<void> Function(OrderDto order) onRequestBill;
  final Future<void> Function(OrderDto order) onRequestCancel;

  const WaiterOrdersBoard({
    super.key,
    required this.mode,
    required this.orders,
    required this.tables,
    required this.onAddItems,
    required this.onSendDraft,
    required this.onAcceptToKitchen,
    required this.onMarkServed,
    required this.onTransfer,
    required this.onRequestBill,
    required this.onRequestCancel,
  });

  @override
  Widget build(BuildContext context) {
    final tableMap = {for (final t in tables) t.id: t};

    final visibleOrders = orders.where((o) {
      if (mode == 'ready') return o.status == 'READY';
      if (mode == 'bill-req') {
        return !['PAID', 'CANCELLED', 'DRAFT'].contains(o.status);
      }
      return !['PAID', 'CANCELLED'].includes(o.status);
    }).toList();

    final grouped = <String, _TableOrderGroup>{};
    for (final o in visibleOrders) {
      final tbl = o.tableId != null ? tableMap[o.tableId] : null;
      final tNum = o.tableNumber ?? tbl?.tableNumber ?? '';
      final key = o.tableId != null ? 'table:${o.tableId}' : 'other:${o.orderType}';
      final existing = grouped[key];
      if (existing != null) {
        existing.orders.add(o);
        existing.totalMinor += o.totals.totalMinor;
      } else {
        grouped[key] = _TableOrderGroup(
          key: key,
          tableNumber: tNum,
          sectionName: tbl?.sectionName ??
              (tNum.isNotEmpty ? 'Dining' : o.orderType.replaceAll('_', ' ')),
          isTable: o.tableId != null && tNum.isNotEmpty,
          orders: [o],
          totalMinor: o.totals.totalMinor,
          currency: o.totals.currency,
        );
      }
    }

    final tableGroups = grouped.values.toList()
      ..sort((a, b) {
        if (a.isTable != b.isTable) return a.isTable ? -1 : 1;
        return a.tableNumber.compareTo(b.tableNumber);
      });

    if (tableGroups.isEmpty) {
      return const Card(
        child: Padding(
          padding: EdgeInsets.all(28),
          child: Column(
            children: [
              Text(
                'No active orders',
                style: TextStyle(fontWeight: FontWeight.w600, fontSize: 15),
              ),
              SizedBox(height: 4),
              Text(
                'Select a table from My Orders to place a new order.',
                style: TextStyle(color: AppColors.textMuted, fontSize: 13),
                textAlign: TextAlign.center,
              ),
            ],
          ),
        ),
      );
    }

    return Column(
      children: [
        for (final group in tableGroups) ...[
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Container(
                        width: 34,
                        height: 34,
                        decoration: BoxDecoration(
                          color: AppColors.primarySoft,
                          borderRadius: BorderRadius.circular(8),
                        ),
                        child: const Icon(
                          Icons.restaurant,
                          size: 16,
                          color: AppColors.primary,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              group.isTable
                                  ? 'Table ${group.tableNumber}'
                                  : group.sectionName,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                                fontSize: 15,
                              ),
                            ),
                            Text(
                              '${group.isTable ? '${group.sectionName} · ' : ''}${group.orders.length} order${group.orders.length == 1 ? '' : 's'}',
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Column(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          const Text(
                            'Table Total',
                            style: TextStyle(
                              fontSize: 11,
                              color: AppColors.textMuted,
                            ),
                          ),
                          Text(
                            formatMoneyMinor(group.totalMinor, group.currency),
                            style: const TextStyle(
                              fontSize: 15,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  for (var idx = 0; idx < group.orders.length; idx++) ...[
                    const Divider(),
                    const SizedBox(height: 10),
                    _buildOrderCard(context, group.orders[idx], group.orders.length > 1),
                    if (idx < group.orders.length - 1) const SizedBox(height: 10),
                  ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
        ],
      ],
    );
  }

  Widget _buildOrderCard(BuildContext context, OrderDto o, bool showOrderTotal) {
    final seatInfo = o.chairNumbers.isNotEmpty
        ? 'Chairs ${o.chairNumbers.map((c) => 'C$c').join(', ')}'
        : 'Full Table';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(
                      text: o.orderNumber,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                    TextSpan(
                      text: ' · $seatInfo',
                      style: const TextStyle(
                        color: AppColors.textMuted,
                        fontSize: 12.5,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            StatusBadge(status: o.status),
          ],
        ),
        const SizedBox(height: 8),
        for (final it in o.items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 2.5),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    '${it.quantity}× ${it.nameSnapshot}${it.variantName != null && it.variantName!.isNotEmpty ? ' (${it.variantName})' : ''}',
                    style: const TextStyle(fontSize: 12.5),
                  ),
                ),
                StatusBadge(status: it.kitchenStatus),
              ],
            ),
          ),
        if (showOrderTotal) ...[
          const SizedBox(height: 6),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              const Text(
                'Order Total',
                style: TextStyle(color: AppColors.textMuted, fontSize: 12.5),
              ),
              Text(
                formatMoneyMinor(o.totals.totalMinor, o.totals.currency),
                style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
              ),
            ],
          ),
        ],
        const SizedBox(height: 10),
        Wrap(
          spacing: 6,
          runSpacing: 6,
          children: [
            if (o.status == 'DRAFT')
              ElevatedButton(
                onPressed: () => onSendDraft(o),
                child: const Text('Send Draft'),
              ),
            if (o.status == 'PENDING_WAITER')
              ElevatedButton(
                onPressed: () => onAcceptToKitchen(o),
                child: const Text('Confirm → Kitchen'),
              ),
            if (!['BILLED', 'PAID', 'CANCELLED', 'PENDING_WAITER'].contains(o.status))
              OutlinedButton(
                onPressed: () => onAddItems(o),
                child: const Text('+ Items'),
              ),
            if (o.status == 'READY')
              ElevatedButton(
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.success,
                ),
                onPressed: () => onMarkServed(o),
                child: const Text('Served'),
              ),
            if (o.orderType == 'DINE_IN' &&
                !['PAID', 'CANCELLED'].contains(o.status))
              OutlinedButton.icon(
                icon: const Icon(Icons.swap_horiz, size: 15),
                label: const Text('Transfer'),
                onPressed: () => _openTransferDialog(context, o),
              ),
            if (!['BILL_REQUESTED', 'BILLED', 'PAID', 'CANCELLED', 'DRAFT']
                .contains(o.status))
              ElevatedButton(
                onPressed: () => onRequestBill(o),
                child: const Text('Bill'),
              ),
            if (!['PAID', 'CANCELLED'].contains(o.status))
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppColors.danger,
                  side: const BorderSide(color: AppColors.danger),
                ),
                onPressed: () => onRequestCancel(o),
                child: const Text('Cancel'),
              ),
          ],
        ),
      ],
    );
  }

  void _openTransferDialog(BuildContext context, OrderDto order) {
    final availableTables =
        tables.where((t) => t.status == 'AVAILABLE').toList();
    String selectedId = '';

    showDialog<void>(
      context: context,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setDialogState) {
            return AlertDialog(
              title: Text('Transfer ${order.orderNumber}'),
              content: DropdownButtonFormField<String>(
                initialValue: selectedId.isEmpty ? null : selectedId,
                hint: const Text('Select available table...'),
                isExpanded: true,
                items: availableTables
                    .map(
                      (t) => DropdownMenuItem(
                        value: t.id,
                        child: Text('Table ${t.tableNumber} (${t.sectionName})'),
                      ),
                    )
                    .toList(),
                onChanged: (val) =>
                    setDialogState(() => selectedId = val ?? ''),
              ),
              actions: [
                TextButton(
                  onPressed: () => Navigator.of(ctx).pop(),
                  child: const Text('Cancel'),
                ),
                ElevatedButton(
                  onPressed: selectedId.isEmpty
                      ? null
                      : () async {
                          Navigator.of(ctx).pop();
                          await onTransfer(order, selectedId);
                        },
                  child: const Text('Confirm Transfer'),
                ),
              ],
            );
          },
        );
      },
    );
  }
}

extension _IterableContains on List<String> {
  bool includes(String value) => contains(value);
}
