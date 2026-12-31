import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/menu_models.dart';
import '../models/table_models.dart';
import '../providers/auth_provider.dart';
import '../providers/waiter_data_provider.dart';
import '../widgets/variation_addon_modal.dart';

class NewOrderScreen extends ConsumerStatefulWidget {
  const NewOrderScreen({super.key});

  @override
  ConsumerState<NewOrderScreen> createState() => _NewOrderScreenState();
}

class _NewOrderScreenState extends ConsumerState<NewOrderScreen> {
  String _selectedCatId = 'ALL';
  String _dietFilter = 'ALL'; // 'ALL' | 'VEG' | 'NON_VEG' | 'EGG'

  void _openItem(MenuItemDto item) {
    if (!item.available) return;
    if (!item.hasCustomizations) {
      ref.read(waiterDataProvider.notifier).addSimpleMenuItem(item);
      return;
    }
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (_) => VariationAddonSheet(
        item: item,
        onSave: (line) {
          ref.read(waiterDataProvider.notifier).addCustomizedLine(line);
        },
      ),
    );
  }

  void _openCartSheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
      ),
      builder: (_) => const _KotCartSheet(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(waiterDataProvider);
    final auth = ref.watch(authProvider);

    if (data.selectedTableId.isEmpty && data.addToOrderTarget == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Text(
                    'Select a Table First',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 6),
                  const Text(
                    'Choose a table from My Tables or Areas & Tables to take or add an order.',
                    textAlign: TextAlign.center,
                    style: TextStyle(color: AppColors.textMuted),
                  ),
                  const SizedBox(height: 16),
                  ElevatedButton.icon(
                    icon: const Icon(Icons.restaurant, size: 16),
                    label: const Text('Go to My Tables'),
                    onPressed: () => context.go('/my-orders'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final hasFavorites = data.menuItems.any((m) => m.favorite);
    final q = data.searchQuery.trim().toLowerCase();

    final filteredItems = data.menuItems.where((m) {
      if (_dietFilter != 'ALL' && m.effectiveDiet != _dietFilter) return false;
      if (q.isNotEmpty) {
        return m.name.toLowerCase().contains(q) ||
            m.description.toLowerCase().contains(q) ||
            (m.shortCode ?? '').toLowerCase().contains(q);
      }
      if (_selectedCatId == 'FAVORITES') {
        return hasFavorites ? m.favorite : true;
      }
      if (_selectedCatId != 'ALL') {
        return m.categoryId == _selectedCatId;
      }
      return true;
    }).toList();

    final activeCats = data.categories.where((c) => c.active).toList();
    final sections = <({String id, String name, List<MenuItemDto> items})>[];
    if (_selectedCatId != 'ALL' && _selectedCatId != 'FAVORITES' && q.isEmpty) {
      if (filteredItems.isNotEmpty) {
        final catName = activeCats
            .where((c) => c.id == _selectedCatId)
            .map((c) => c.name)
            .firstOrNull;
        sections.add((
          id: _selectedCatId,
          name: catName ?? 'Menu',
          items: filteredItems,
        ));
      }
    } else {
      final groupedIds = <String>{};
      for (final c in activeCats) {
        final items = filteredItems.where((m) => m.categoryId == c.id).toList();
        if (items.isNotEmpty) {
          sections.add((id: c.id, name: c.name, items: items));
          for (final i in items) {
            groupedIds.add(i.id);
          }
        }
      }
      final other =
          filteredItems.where((m) => !groupedIds.contains(m.id)).toList();
      if (other.isNotEmpty) {
        sections.add((id: 'other', name: 'Other Items', items: other));
      }
    }

    DiningTableDto? currentTable;
    for (final t in data.tables) {
      if (t.id == data.selectedTableId) {
        currentTable = t;
        break;
      }
    }

    final tableLabel = data.addToOrderTarget != null
        ? 'Add KOT · ${data.addToOrderTarget!.orderNumber}'
        : currentTable != null
            ? 'Table ${currentTable.tableNumber}${data.selectedChairNumbers.isNotEmpty ? ' · ${data.selectedChairNumbers.map((c) => 'C$c').join(', ')}' : ' · Full'}'
            : 'No Table (NA)';

    final draftTotal = data.draftLines.fold<int>(
      0,
      (sum, l) => sum + l.unitPriceMinor * l.quantity,
    );
    final totalQty = data.draftLines.fold<int>(0, (sum, l) => sum + l.quantity);

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 14, 6),
          child: Row(
            children: [
              OutlinedButton.icon(
                icon: const Icon(Icons.arrow_back, size: 15),
                label: const Text('Tables'),
                onPressed: () => context.go('/my-orders'),
              ),
              const SizedBox(width: 8),
              InkWell(
                onTap: _openCartSheet,
                borderRadius: BorderRadius.circular(999),
                child: Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 7,
                  ),
                  decoration: BoxDecoration(
                    color: AppColors.primarySoft,
                    borderRadius: BorderRadius.circular(999),
                    border: Border.all(
                      color: AppColors.primary.withValues(alpha: 0.35),
                    ),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.restaurant,
                        size: 14,
                        color: AppColors.primary,
                      ),
                      const SizedBox(width: 6),
                      Text(
                        tableLabel,
                        style: const TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 12.5,
                          color: AppColors.primaryHover,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
          child: Row(
            children: [
              _PillTab(
                label: 'All',
                selected: _selectedCatId == 'ALL',
                onTap: () => setState(() => _selectedCatId = 'ALL'),
              ),
              if (hasFavorites) ...[
                const SizedBox(width: 6),
                _PillTab(
                  label: 'Bestsellers',
                  selected: _selectedCatId == 'FAVORITES',
                  onTap: () => setState(() => _selectedCatId = 'FAVORITES'),
                ),
              ],
              for (final c in activeCats) ...[
                const SizedBox(width: 6),
                _PillTab(
                  label: c.name,
                  selected: _selectedCatId == c.id,
                  onTap: () => setState(() => _selectedCatId = c.id),
                ),
              ],
            ],
          ),
        ),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(14, 4, 14, 8),
          child: Row(
            children: [
              for (final d in const [
                ('ALL', 'All Diet'),
                ('VEG', 'Veg'),
                ('NON_VEG', 'Non-Veg'),
                ('EGG', 'Egg'),
              ]) ...[
                ChoiceChip(
                  label: Text(d.$2),
                  selected: _dietFilter == d.$1,
                  selectedColor: AppColors.primarySoft,
                  labelStyle: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: _dietFilter == d.$1
                        ? AppColors.primaryHover
                        : AppColors.text,
                  ),
                  onSelected: (_) => setState(() => _dietFilter = d.$1),
                ),
                const SizedBox(width: 6),
              ],
            ],
          ),
        ),
        Expanded(
          child: sections.isEmpty
              ? Center(
                  child: Text(
                    q.isNotEmpty
                        ? 'No dishes match your search.'
                        : 'No menu items available.',
                    style: const TextStyle(color: AppColors.textMuted),
                  ),
                )
              : ListView.builder(
                  padding: const EdgeInsets.fromLTRB(14, 4, 14, 90),
                  itemCount: sections.length,
                  itemBuilder: (_, idx) {
                    final sec = sections[idx];
                    return Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 8),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(
                                sec.name,
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                '${sec.items.length} item${sec.items.length == 1 ? '' : 's'}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: AppColors.textMuted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        for (final item in sec.items)
                          _buildMenuItemCard(item, data, auth.serverUrl),
                      ],
                    );
                  },
                ),
        ),
        if (totalQty > 0)
          Container(
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 12),
            decoration: const BoxDecoration(
              color: AppColors.surface,
              border: Border(top: BorderSide(color: AppColors.border)),
            ),
            child: InkWell(
              onTap: _openCartSheet,
              borderRadius: BorderRadius.circular(10),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 12,
                ),
                decoration: BoxDecoration(
                  color: AppColors.primary,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.shopping_bag_outlined,
                      color: Colors.white,
                      size: 18,
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        '$totalQty item${totalQty == 1 ? '' : 's'} · ${formatMoneyMinor(draftTotal)}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                          fontSize: 14,
                        ),
                      ),
                    ),
                    const Text(
                      'View KOT',
                      style: TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                    const SizedBox(width: 4),
                    const Icon(
                      Icons.keyboard_arrow_up,
                      color: Colors.white,
                      size: 18,
                    ),
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildMenuItemCard(
    MenuItemDto item,
    WaiterDataState data,
    String serverUrl,
  ) {
    final hasCustom = item.hasCustomizations;
    final simpleIdx = !hasCustom
        ? data.draftLines.indexWhere(
            (l) =>
                l.menuItem.id == item.id &&
                l.variantId == null &&
                l.modifierIds.isEmpty &&
                l.notes.isEmpty,
          )
        : -1;
    final customCount = hasCustom
        ? data.draftLines
            .where((l) => l.menuItem.id == item.id)
            .fold<int>(0, (s, l) => s + l.quantity)
        : 0;

    final imageUrl = item.imageUrl != null && item.imageUrl!.isNotEmpty
        ? (item.imageUrl!.startsWith('http')
            ? item.imageUrl!
            : '$serverUrl${item.imageUrl!}')
        : null;

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: Opacity(
        opacity: item.available ? 1.0 : 0.55,
        child: Padding(
          padding: const EdgeInsets.all(10),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  width: 52,
                  height: 52,
                  color: AppColors.surfaceMuted,
                  child: imageUrl != null
                      ? Image.network(
                          imageUrl,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => const Icon(
                            Icons.restaurant,
                            size: 20,
                            color: AppColors.textMuted,
                          ),
                        )
                      : const Icon(
                          Icons.restaurant,
                          size: 20,
                          color: AppColors.textMuted,
                        ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        _DietIndicator(diet: item.effectiveDiet),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            item.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontWeight: FontWeight.w600,
                              fontSize: 13.5,
                            ),
                          ),
                        ),
                        if (item.shortCode != null &&
                            item.shortCode!.isNotEmpty)
                          Container(
                            margin: const EdgeInsets.only(left: 6),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: AppColors.surfaceMuted,
                              borderRadius: BorderRadius.circular(4),
                            ),
                            child: Text(
                              item.shortCode!,
                              style: const TextStyle(
                                fontSize: 10.5,
                                fontWeight: FontWeight.w600,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      formatMoneyMinor(item.basePriceMinor, item.currency),
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              if (simpleIdx >= 0)
                Container(
                  decoration: BoxDecoration(
                    color: AppColors.primary,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      IconButton(
                        constraints: const BoxConstraints(
                          minWidth: 32,
                          minHeight: 32,
                        ),
                        padding: EdgeInsets.zero,
                        icon: const Icon(
                          Icons.remove,
                          size: 15,
                          color: Colors.white,
                        ),
                        onPressed: () => ref
                            .read(waiterDataProvider.notifier)
                            .updateDraftQty(simpleIdx, -1),
                      ),
                      Text(
                        '${data.draftLines[simpleIdx].quantity}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      IconButton(
                        constraints: const BoxConstraints(
                          minWidth: 32,
                          minHeight: 32,
                        ),
                        padding: EdgeInsets.zero,
                        icon: const Icon(
                          Icons.add,
                          size: 15,
                          color: Colors.white,
                        ),
                        onPressed: () => ref
                            .read(waiterDataProvider.notifier)
                            .updateDraftQty(simpleIdx, 1),
                      ),
                    ],
                  ),
                )
              else
                OutlinedButton(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppColors.primary,
                    side: const BorderSide(color: AppColors.primary),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                  ),
                  onPressed: item.available ? () => _openItem(item) : null,
                  child: Text(
                    customCount > 0 ? '+ Add ($customCount)' : '+ Add',
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DietIndicator extends StatelessWidget {
  final String diet;

  const _DietIndicator({required this.diet});

  @override
  Widget build(BuildContext context) {
    final color = diet == 'VEG'
        ? AppColors.success
        : diet == 'EGG'
            ? AppColors.warning
            : AppColors.danger;

    return Container(
      width: 14,
      height: 14,
      decoration: BoxDecoration(
        border: Border.all(color: color, width: 1.5),
        borderRadius: BorderRadius.circular(3),
      ),
      child: Center(
        child: Container(
          width: 6,
          height: 6,
          decoration: BoxDecoration(
            color: color,
            shape: BoxShape.circle,
          ),
        ),
      ),
    );
  }
}

class _PillTab extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;

  const _PillTab({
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
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 7),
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

class _KotCartSheet extends ConsumerWidget {
  const _KotCartSheet();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(waiterDataProvider);
    final notifier = ref.read(waiterDataProvider.notifier);

    DiningTableDto? currentTable;
    for (final t in data.tables) {
      if (t.id == data.selectedTableId) {
        currentTable = t;
        break;
      }
    }

    final activeOnTable = currentTable != null
        ? data.orders
            .where(
              (o) =>
                  o.tableId == currentTable!.id &&
                  !['PAID', 'CANCELLED', 'HOLD'].contains(o.status),
            )
            .toList()
        : const [];
    final hasFullOrder = activeOnTable.any((o) => o.chairNumbers.isEmpty);
    final occupiedSet = <int>{};
    if (currentTable != null) {
      for (final o in activeOnTable) {
        if (o.chairNumbers.isEmpty) {
          for (var c = 1; c <= currentTable.capacity; c++) {
            occupiedSet.add(c);
          }
        } else {
          occupiedSet.addAll(o.chairNumbers);
        }
      }
    }

    final draftTotal = data.draftLines.fold<int>(
      0,
      (sum, l) => sum + l.unitPriceMinor * l.quantity,
    );

    return SafeArea(
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.85,
        ),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      data.addToOrderTarget != null
                          ? 'Add KOT · ${data.addToOrderTarget!.orderNumber}'
                          : 'Current KOT',
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const Divider(),
              Flexible(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (data.addToOrderTarget == null) ...[
                        const Text(
                          'Table',
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textMuted,
                          ),
                        ),
                        const SizedBox(height: 6),
                        DropdownButtonFormField<String>(
                          initialValue: data.selectedTableId,
                          isExpanded: true,
                          items: [
                            const DropdownMenuItem(
                              value: '',
                              child: Text('No Table (NA / Extra)'),
                            ),
                            ...data.tables.map(
                              (t) => DropdownMenuItem(
                                value: t.id,
                                child: Text(
                                  'Table ${t.tableNumber} (${t.capacity} Chairs · ${t.status})',
                                ),
                              ),
                            ),
                          ],
                          onChanged: (val) =>
                              notifier.setSelectedTableId(val ?? ''),
                        ),
                        if (currentTable != null) ...[
                          const SizedBox(height: 12),
                          Text(
                            'Seat / Chair (${data.selectedChairNumbers.isNotEmpty ? data.selectedChairNumbers.map((c) => 'C$c').join(', ') : 'Full Table'})',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppColors.textMuted,
                            ),
                          ),
                          const SizedBox(height: 6),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              ElevatedButton(
                                style: ElevatedButton.styleFrom(
                                  backgroundColor:
                                      data.selectedChairNumbers.isEmpty &&
                                              activeOnTable.isEmpty
                                          ? AppColors.primary
                                          : AppColors.surfaceMuted,
                                  foregroundColor:
                                      data.selectedChairNumbers.isEmpty &&
                                              activeOnTable.isEmpty
                                          ? Colors.white
                                          : AppColors.text,
                                ),
                                onPressed: activeOnTable.isNotEmpty
                                    ? null
                                    : () => notifier.setSelectedChairs(const []),
                                child: const Text('Full Table'),
                              ),
                              if (!hasFullOrder)
                                for (var c = 1;
                                    c <=
                                        (currentTable.capacity > 0
                                            ? currentTable.capacity
                                            : 1);
                                    c++)
                                  Builder(
                                    builder: (_) {
                                      final busy = occupiedSet.contains(c);
                                      final selected =
                                          data.selectedChairNumbers.contains(c);
                                      return OutlinedButton(
                                        style: OutlinedButton.styleFrom(
                                          backgroundColor: busy
                                              ? AppColors.tableKotBg
                                              : selected
                                                  ? AppColors.primary
                                                  : AppColors.surface,
                                          foregroundColor: busy
                                              ? AppColors.tableKotText
                                              : selected
                                                  ? Colors.white
                                                  : AppColors.text,
                                        ),
                                        onPressed: busy
                                            ? null
                                            : () {
                                                final next = selected
                                                    ? data.selectedChairNumbers
                                                        .where((x) => x != c)
                                                        .toList()
                                                    : [
                                                        ...data
                                                            .selectedChairNumbers,
                                                        c,
                                                      ]..sort();
                                                notifier.setSelectedChairs(next);
                                              },
                                        child: Text(busy ? 'C$c Busy' : 'C$c'),
                                      );
                                    },
                                  ),
                            ],
                          ),
                        ],
                        const SizedBox(height: 12),
                      ],
                      if (data.draftLines.isEmpty)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: 20),
                          child: Center(
                            child: Text(
                              'Tap dishes from the menu to build your KOT.',
                              style: TextStyle(color: AppColors.textMuted),
                            ),
                          ),
                        )
                      else
                        for (var i = 0; i < data.draftLines.length; i++) ...[
                          Builder(
                            builder: (_) {
                              final d = data.draftLines[i];
                              return Padding(
                                padding: const EdgeInsets.symmetric(vertical: 6),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${d.menuItem.name}${d.variantName != null ? ' (${d.variantName})' : ''}',
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w600,
                                              fontSize: 13.5,
                                            ),
                                          ),
                                          if (d.addonNames.isNotEmpty)
                                            Text(
                                              '+ ${d.addonNames.join(', ')}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: AppColors.textMuted,
                                              ),
                                            ),
                                          if (d.notes.isNotEmpty)
                                            Text(
                                              'Note: ${d.notes}',
                                              style: const TextStyle(
                                                fontSize: 12,
                                                color: AppColors.textMuted,
                                              ),
                                            ),
                                          Text(
                                            formatMoneyMinor(
                                              d.unitPriceMinor * d.quantity,
                                              d.menuItem.currency,
                                            ),
                                            style: const TextStyle(
                                              fontSize: 12,
                                              color: AppColors.textMuted,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        IconButton(
                                          icon: const Icon(
                                            Icons.remove_circle_outline,
                                            size: 20,
                                          ),
                                          onPressed: () =>
                                              notifier.updateDraftQty(i, -1),
                                        ),
                                        Text(
                                          '${d.quantity}',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                        IconButton(
                                          icon: const Icon(
                                            Icons.add_circle_outline,
                                            size: 20,
                                          ),
                                          onPressed: () =>
                                              notifier.updateDraftQty(i, 1),
                                        ),
                                      ],
                                    ),
                                  ],
                                ),
                              );
                            },
                          ),
                        ],
                    ],
                  ),
                ),
              ),
              const Divider(),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 10),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Estimated Total',
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 15,
                      ),
                    ),
                    Text(
                      formatMoneyMinor(draftTotal),
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 15,
                      ),
                    ),
                  ],
                ),
              ),
              Row(
                children: [
                  if (data.addToOrderTarget == null) ...[
                    Expanded(
                      child: OutlinedButton(
                        onPressed: data.draftLines.isEmpty
                            ? null
                            : () async {
                                Navigator.of(context).pop();
                                final ok = await notifier.submitOrder(true);
                                if (ok && context.mounted) {
                                  context.go('/active');
                                }
                              },
                        child: const Text('Hold / Draft'),
                      ),
                    ),
                    const SizedBox(width: 8),
                  ],
                  Expanded(
                    flex: 2,
                    child: ElevatedButton(
                      onPressed: data.draftLines.isEmpty
                          ? null
                          : () async {
                              Navigator.of(context).pop();
                              final ok = await notifier.submitOrder(false);
                              if (ok && context.mounted) {
                                context.go('/active');
                              }
                            },
                      child: Text(
                        data.addToOrderTarget != null
                            ? 'Send Added KOT'
                            : 'Send KOT to Kitchen',
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
