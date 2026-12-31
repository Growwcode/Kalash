import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/order_models.dart';
import '../models/table_models.dart';

class WaiterTablesBoard extends StatefulWidget {
  final List<DiningTableDto> tables;
  final List<OrderDto> orders;
  final void Function(
    String tableId,
    OrderDto? existingOrder,
    List<int> chairNumbers,
  ) onSelectTable;

  const WaiterTablesBoard({
    super.key,
    required this.tables,
    required this.orders,
    required this.onSelectTable,
  });

  @override
  State<WaiterTablesBoard> createState() => _WaiterTablesBoardState();
}

class _WaiterTablesBoardState extends State<WaiterTablesBoard> {
  String _selectedSection = 'ALL';

  List<OrderDto> _activeOrders(String tableId) {
    return widget.orders
        .where(
          (o) =>
              o.tableId == tableId &&
              !['PAID', 'CANCELLED', 'HOLD'].contains(o.status),
        )
        .toList();
  }

  @override
  Widget build(BuildContext context) {
    final grouped = <String, List<DiningTableDto>>{};
    for (final t in widget.tables) {
      final key = t.sectionName.isNotEmpty ? t.sectionName : 'Dining Area';
      grouped.putIfAbsent(key, () => []).add(t);
    }

    final sections = grouped.entries.map((e) {
      final sorted = [...e.value]..sort((a, b) => a.tableNumber.compareTo(b.tableNumber));
      return MapEntry(e.key, sorted);
    }).toList();

    final activeSection = _selectedSection == 'ALL' ||
            sections.any((s) => s.key == _selectedSection)
        ? _selectedSection
        : 'ALL';

    final visibleSections = activeSection == 'ALL'
        ? sections
        : sections.where((s) => s.key == activeSection).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (sections.length > 1) ...[
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                _SectionTab(
                  label: 'All (${widget.tables.length})',
                  selected: activeSection == 'ALL',
                  onTap: () => setState(() => _selectedSection = 'ALL'),
                ),
                const SizedBox(width: 8),
                for (final sec in sections) ...[
                  _SectionTab(
                    label: '${sec.key} (${sec.value.length})',
                    selected: activeSection == sec.key,
                    onTap: () => setState(() => _selectedSection = sec.key),
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),
          const SizedBox(height: 12),
        ],
        if (visibleSections.isEmpty)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Center(
                child: Text(
                  'No tables match your search.',
                  style: TextStyle(color: AppColors.textMuted),
                ),
              ),
            ),
          )
        else
          for (final sec in visibleSections) ...[
            _buildSectionCard(context, sec.key, sec.value),
            const SizedBox(height: 14),
          ],
      ],
    );
  }

  Widget _buildSectionCard(
    BuildContext context,
    String secName,
    List<DiningTableDto> secTables,
  ) {
    final activeCount = secTables
        .where(
          (t) =>
              _activeOrders(t.id).isNotEmpty ||
              t.status == 'OCCUPIED' ||
              t.status == 'BILL_REQUESTED',
        )
        .length;
    final freeCount = secTables.length - activeCount;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    secName,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (activeCount > 0) ...[
                  Container(
                    padding:
                        const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                    decoration: BoxDecoration(
                      color: AppColors.warningSoft,
                      borderRadius: BorderRadius.circular(999),
                    ),
                    child: Text(
                      '$activeCount Active',
                      style: const TextStyle(
                        color: AppColors.warning,
                        fontSize: 11,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  const SizedBox(width: 6),
                ],
                Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: AppColors.successSoft,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    '$freeCount Free',
                    style: const TextStyle(
                      color: AppColors.success,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            LayoutBuilder(
              builder: (ctx, constraints) {
                final width = constraints.maxWidth;
                final cols = width >= 540 ? 4 : (width >= 340 ? 3 : 2);
                return GridView.builder(
                  shrinkWrap: true,
                  physics: const NeverScrollableScrollPhysics(),
                  itemCount: secTables.length,
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: cols,
                    crossAxisSpacing: 10,
                    mainAxisSpacing: 10,
                    childAspectRatio: 0.95,
                  ),
                  itemBuilder: (_, idx) => _buildTableTile(secTables[idx]),
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildTableTile(DiningTableDto t) {
    final activeOrders = _activeOrders(t.id);
    final totalMinor =
        activeOrders.fold<int>(0, (s, o) => s + o.totals.totalMinor);
    final hasFull = activeOrders.any((o) => o.chairNumbers.isEmpty);
    final occupiedChairs = <int>{};
    for (final o in activeOrders) {
      if (o.chairNumbers.isEmpty) {
        for (var c = 1; c <= (t.capacity > 0 ? t.capacity : 1); c++) {
          occupiedChairs.add(c);
        }
      } else {
        occupiedChairs.addAll(o.chairNumbers);
      }
    }

    Color bg = AppColors.surface;
    Color border = AppColors.borderDashed;
    Color fg = AppColors.text;

    if (t.status == 'RESERVED' && activeOrders.isEmpty) {
      bg = AppColors.tableReservedBg;
      border = AppColors.tableReservedBorder;
      fg = AppColors.tableReservedText;
    } else if (activeOrders.any((o) => o.status == 'BILLED') ||
        t.status == 'BILL_REQUESTED') {
      bg = AppColors.tableBilledBg;
      border = AppColors.tableBilledBorder;
      fg = AppColors.tableBilledText;
    } else if (activeOrders
        .any((o) => o.status == 'IN_KITCHEN' || o.kotCount > 0)) {
      bg = AppColors.tableKotBg;
      border = AppColors.tableKotBorder;
      fg = AppColors.tableKotText;
    } else if (activeOrders.isNotEmpty || t.status == 'OCCUPIED') {
      bg = AppColors.tableOccupiedBg;
      border = AppColors.tableOccupiedBorder;
      fg = AppColors.tableOccupiedText;
    }

    final showChairBtn = t.capacity > 1 &&
        !hasFull &&
        !(t.status == 'RESERVED' && activeOrders.isEmpty);

    final statusSub = activeOrders.isNotEmpty
        ? (hasFull
            ? '${activeOrders.first.status} · Full'
            : '${activeOrders.length} Ord · ${occupiedChairs.length}/${t.capacity} Ch')
        : (t.status == 'RESERVED' &&
                (t.upcomingReservations.isNotEmpty || t.reservationTime != null)
            ? (t.upcomingReservations.isNotEmpty
                ? t.upcomingReservations.first.slotLabel
                : (t.reservationTime ?? 'RESERVED'))
            : t.status);

    return Container(
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border, width: 1.5),
      ),
      child: Column(
        children: [
          Expanded(
            child: InkWell(
              borderRadius: BorderRadius.circular(9),
              onTap: () {
                final isChairSplit =
                    activeOrders.any((o) => o.chairNumbers.isNotEmpty);
                if (activeOrders.isEmpty) {
                  widget.onSelectTable(t.id, null, const []);
                  return;
                }
                if (activeOrders.length == 1 && !isChairSplit) {
                  widget.onSelectTable(t.id, activeOrders.first, const []);
                  return;
                }
                _openChairModal(t);
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      t.tableNumber,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: fg,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      activeOrders.isNotEmpty
                          ? formatMoneyMinor(totalMinor)
                          : '${t.capacity} Chairs',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, color: fg),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      statusSub,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 10,
                        color: fg.withValues(alpha: 0.8),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
          if (showChairBtn)
            InkWell(
              onTap: () => _openChairModal(t),
              child: Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(vertical: 4),
                decoration: BoxDecoration(
                  color: Colors.black.withValues(alpha: 0.06),
                  borderRadius: const BorderRadius.vertical(
                    bottom: Radius.circular(8),
                  ),
                ),
                child: Text(
                  'Chairs',
                  textAlign: TextAlign.center,
                  style: TextStyle(
                    fontSize: 10.5,
                    fontWeight: FontWeight.w600,
                    color: fg,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  void _openChairModal(DiningTableDto tbl) {
    final activeOrders = _activeOrders(tbl.id);
    final hasFull = activeOrders.any((o) => o.chairNumbers.isEmpty);
    final occupiedMap = <int, OrderDto>{};
    for (final o in activeOrders) {
      if (o.chairNumbers.isEmpty) {
        for (var c = 1; c <= tbl.capacity; c++) {
          occupiedMap[c] = o;
        }
      } else {
        for (final c in o.chairNumbers) {
          occupiedMap[c] = o;
        }
      }
    }

    final pickedChairs = <int>{};

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setModalState) {
            return SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'Table ${tbl.tableNumber} — Chairs & Orders',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.close),
                            onPressed: () => Navigator.of(ctx).pop(),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      if (tbl.upcomingReservations.isNotEmpty ||
                          (tbl.status == 'RESERVED' && activeOrders.isEmpty))
                        Container(
                          margin: const EdgeInsets.only(bottom: 12),
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: AppColors.warningSoft,
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              if (tbl.upcomingReservations.isNotEmpty) ...[
                                const Text(
                                  'Upcoming Reservations:',
                                  style: TextStyle(fontWeight: FontWeight.w700),
                                ),
                                for (final r in tbl.upcomingReservations)
                                  Text('• ${r.customerName} (${r.slotLabel})'),
                              ] else
                                Text(
                                  'Reserved for ${tbl.reservationName ?? 'Guest'} (${tbl.reservationTime ?? 'Booked'})',
                                ),
                            ],
                          ),
                        ),
                      if (activeOrders.isEmpty)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 12),
                          child: ElevatedButton(
                            onPressed: () {
                              Navigator.of(ctx).pop();
                              widget.onSelectTable(tbl.id, null, const []);
                            },
                            child: Text(
                              'Full Table (${tbl.capacity} Chairs) — New Order',
                            ),
                          ),
                        ),
                      if (activeOrders.isNotEmpty) ...[
                        Text(
                          'Running Orders on ${tbl.tableNumber}',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 6),
                        for (final o in activeOrders) ...[
                          Container(
                            margin: const EdgeInsets.only(bottom: 6),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(
                              border: Border.all(color: AppColors.border),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        '${o.chairNumbers.isNotEmpty ? o.chairNumbers.map((c) => 'C$c').join(', ') : 'Full Table'} · ${o.orderNumber}',
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                          fontSize: 13,
                                        ),
                                      ),
                                      Text(
                                        '${o.status} · ${formatMoneyMinor(o.totals.totalMinor)}',
                                        style: const TextStyle(
                                          fontSize: 11.5,
                                          color: AppColors.textMuted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                ElevatedButton(
                                  onPressed: () {
                                    Navigator.of(ctx).pop();
                                    widget.onSelectTable(
                                      tbl.id,
                                      o,
                                      o.chairNumbers,
                                    );
                                  },
                                  child: const Text('+ Add Items'),
                                ),
                              ],
                            ),
                          ),
                        ],
                        const SizedBox(height: 8),
                      ],
                      if (!hasFull) ...[
                        const Text(
                          'Select Chair(s) for Separate Customer Order',
                          style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: List.generate(tbl.capacity, (i) {
                            final chairNum = i + 1;
                            final busy = occupiedMap[chairNum];
                            final checked = pickedChairs.contains(chairNum);
                            return InkWell(
                              onTap: busy != null
                                  ? null
                                  : () {
                                      setModalState(() {
                                        if (checked) {
                                          pickedChairs.remove(chairNum);
                                        } else {
                                          pickedChairs.add(chairNum);
                                        }
                                      });
                                    },
                              child: Container(
                                width: 100,
                                padding: const EdgeInsets.all(8),
                                decoration: BoxDecoration(
                                  color: busy != null
                                      ? AppColors.tableKotBg
                                      : checked
                                          ? AppColors.primarySoft
                                          : AppColors.surface,
                                  borderRadius: BorderRadius.circular(8),
                                  border: Border.all(
                                    color: busy != null
                                        ? AppColors.tableKotBorder
                                        : checked
                                            ? AppColors.primary
                                            : AppColors.border,
                                  ),
                                ),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      '${checked ? '✓ ' : ''}Chair $chairNum',
                                      style: TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 12.5,
                                        color: busy != null
                                            ? AppColors.tableKotText
                                            : checked
                                                ? AppColors.primaryHover
                                                : AppColors.text,
                                      ),
                                    ),
                                    Text(
                                      busy != null
                                          ? formatMoneyMinor(
                                              busy.totals.totalMinor,
                                            )
                                          : checked
                                              ? 'Selected'
                                              : 'Free',
                                      style: const TextStyle(fontSize: 10.5),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }),
                        ),
                        if (pickedChairs.isNotEmpty) ...[
                          const SizedBox(height: 12),
                          ElevatedButton(
                            onPressed: () {
                              final chosen = pickedChairs.toList()..sort();
                              Navigator.of(ctx).pop();
                              widget.onSelectTable(tbl.id, null, chosen);
                            },
                            child: Text(
                              'Take Order (${(pickedChairs.toList()..sort()).map((c) => 'C$c').join(', ')})',
                            ),
                          ),
                        ],
                      ],
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
  }
}

class _SectionTab extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _SectionTab({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(999),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
        decoration: BoxDecoration(
          color: selected ? AppColors.primary : AppColors.surface,
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: selected ? AppColors.primary : AppColors.border,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12.5,
            fontWeight: FontWeight.w600,
            color: selected ? Colors.white : AppColors.text,
          ),
        ),
      ),
    );
  }
}
