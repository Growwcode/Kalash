import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../models/menu_models.dart';
import '../models/order_models.dart';

class VariationAddonSheet extends StatefulWidget {
  final MenuItemDto item;
  final void Function(WaiterDraftLine line) onSave;

  const VariationAddonSheet({
    super.key,
    required this.item,
    required this.onSave,
  });

  @override
  State<VariationAddonSheet> createState() => _VariationAddonSheetState();
}

class _VariationAddonSheetState extends State<VariationAddonSheet> {
  late String _selectedVariantId;
  final Set<String> _selectedIds = {};
  final TextEditingController _notesCtrl = TextEditingController();

  @override
  void initState() {
    super.initState();
    _selectedVariantId =
        widget.item.variants.isNotEmpty ? widget.item.variants.first.id : '';
  }

  @override
  void dispose() {
    _notesCtrl.dispose();
    super.dispose();
  }

  int get _variantPriceMinor {
    if (_selectedVariantId.isEmpty) return widget.item.basePriceMinor;
    final v = widget.item.variants.firstWhere(
      (x) => x.id == _selectedVariantId,
      orElse: () => const MenuVariantDto(id: '', name: '', priceDeltaMinor: 0),
    );
    final price = widget.item.basePriceMinor + v.priceDeltaMinor;
    return price < 0 ? 0 : price;
  }

  int _optionPriceMinor(MenuAddonOptionDto opt) {
    if (_selectedVariantId.isNotEmpty &&
        opt.variantPricesMinor != null &&
        opt.variantPricesMinor!.containsKey(_selectedVariantId)) {
      return opt.variantPricesMinor![_selectedVariantId]!;
    }
    return opt.priceMinor;
  }

  int get _addonsTotalMinor {
    var total = 0;
    for (final grp in widget.item.addonGroups) {
      for (final opt in grp.options) {
        if (_selectedIds.contains(opt.id)) {
          total += _optionPriceMinor(opt);
        }
      }
    }
    for (final mod in widget.item.modifiers) {
      if (_selectedIds.contains(mod.id)) {
        total += mod.priceMinor;
      }
    }
    return total;
  }

  void _toggleGroupOption(MenuAddonGroupDto grp, String optId) {
    if (_selectedIds.contains(optId)) {
      setState(() => _selectedIds.remove(optId));
      return;
    }
    final groupIds = grp.options.map((o) => o.id).toSet();
    final count = _selectedIds.where(groupIds.contains).length;
    if (grp.maxSelect > 0 && count >= grp.maxSelect) {
      _showNotice('You can select max ${grp.maxSelect} addon(s).');
      return;
    }
    setState(() => _selectedIds.add(optId));
  }

  void _showNotice(String message) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Notice'),
        content: Text(message),
        actions: [
          ElevatedButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  void _handleSave() {
    for (final grp in widget.item.addonGroups) {
      final groupIds = grp.options.map((o) => o.id).toSet();
      final count = _selectedIds.where(groupIds.contains).length;
      if (grp.minSelect > 0 && count < grp.minSelect) {
        _showNotice(
          'Please select at least ${grp.minSelect} option(s) in ${grp.name}.',
        );
        return;
      }
    }

    MenuVariantDto? variant;
    for (final v in widget.item.variants) {
      if (v.id == _selectedVariantId) {
        variant = v;
        break;
      }
    }

    final addonNames = <String>[];
    for (final grp in widget.item.addonGroups) {
      for (final opt in grp.options) {
        if (_selectedIds.contains(opt.id)) addonNames.add(opt.name);
      }
    }
    for (final mod in widget.item.modifiers) {
      if (_selectedIds.contains(mod.id)) addonNames.add(mod.name);
    }

    widget.onSave(
      WaiterDraftLine(
        id: 'wl-${DateTime.now().microsecondsSinceEpoch}',
        menuItem: widget.item,
        variantId: variant?.id,
        variantName: variant?.name,
        modifierIds: _selectedIds.toList(),
        addonNames: addonNames,
        unitPriceMinor: _variantPriceMinor + _addonsTotalMinor,
        quantity: 1,
        notes: _notesCtrl.text.trim(),
      ),
    );
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.item;
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: Container(
        constraints: BoxConstraints(
          maxHeight: MediaQuery.of(context).size.height * 0.85,
        ),
        decoration: const BoxDecoration(
          color: AppColors.surface,
          borderRadius: BorderRadius.vertical(top: Radius.circular(16)),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 8, 10),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      item.name,
                      style: const TextStyle(
                        fontSize: 17,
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
            ),
            const Divider(),
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (item.variants.isNotEmpty) ...[
                      const Text(
                        'Variation',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: item.variants.map((v) {
                          final active = _selectedVariantId == v.id;
                          final price =
                              (item.basePriceMinor + v.priceDeltaMinor)
                                  .clamp(0, 99999999);
                          return _ChoiceChipBox(
                            title: v.name,
                            subtitle: formatMoneyMinor(price, item.currency),
                            selected: active,
                            onTap: () =>
                                setState(() => _selectedVariantId = v.id),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),
                    ],
                    for (final grp in item.addonGroups) ...[
                      Text(
                        '${grp.name}${grp.maxSelect > 0 ? ' (Max ${grp.maxSelect})' : ''}',
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: grp.options.map((opt) {
                          final checked = _selectedIds.contains(opt.id);
                          return _ChoiceChipBox(
                            title: opt.name,
                            subtitle: formatMoneyMinor(
                              _optionPriceMinor(opt),
                              item.currency,
                            ),
                            selected: checked,
                            enabled: opt.available,
                            onTap: () => _toggleGroupOption(grp, opt.id),
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),
                    ],
                    if (item.modifiers.isNotEmpty) ...[
                      const Text(
                        'Addons & Modifiers',
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: item.modifiers.map((mod) {
                          final checked = _selectedIds.contains(mod.id);
                          return _ChoiceChipBox(
                            title: mod.name,
                            subtitle: formatMoneyMinor(
                              mod.priceMinor,
                              item.currency,
                            ),
                            selected: checked,
                            enabled: mod.available,
                            onTap: () {
                              setState(() {
                                if (checked) {
                                  _selectedIds.remove(mod.id);
                                } else {
                                  _selectedIds.add(mod.id);
                                }
                              });
                            },
                          );
                        }).toList(),
                      ),
                      const SizedBox(height: 14),
                    ],
                    const Text(
                      'Kitchen Notes',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w600,
                        color: AppColors.textMuted,
                      ),
                    ),
                    const SizedBox(height: 6),
                    TextField(
                      controller: _notesCtrl,
                      decoration: const InputDecoration(
                        hintText: 'e.g., Less spicy, no onion',
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const Divider(),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              child: Row(
                children: [
                  Text(
                    formatMoneyMinor(
                      _variantPriceMinor + _addonsTotalMinor,
                      item.currency,
                    ),
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const Spacer(),
                  OutlinedButton(
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('Cancel'),
                  ),
                  const SizedBox(width: 8),
                  ElevatedButton(
                    onPressed: _handleSave,
                    child: const Text('Add to Order'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ChoiceChipBox extends StatelessWidget {
  final String title;
  final String subtitle;
  final bool selected;
  final bool enabled;
  final VoidCallback onTap;

  const _ChoiceChipBox({
    required this.title,
    required this.subtitle,
    required this.selected,
    this.enabled = true,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: enabled ? onTap : null,
      borderRadius: BorderRadius.circular(8),
      child: Opacity(
        opacity: enabled ? 1.0 : 0.5,
        child: Container(
          constraints: const BoxConstraints(minWidth: 108),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(
            color: selected ? AppColors.primary : AppColors.surface,
            borderRadius: BorderRadius.circular(8),
            border: Border.all(
              color: selected ? AppColors.primaryHover : AppColors.border,
              width: selected ? 1.8 : 1.2,
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [
              Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    title,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: selected ? Colors.white : AppColors.text,
                    ),
                  ),
                  if (selected) ...[
                    const SizedBox(width: 6),
                    const Icon(Icons.check, size: 14, color: Colors.white),
                  ],
                ],
              ),
              const SizedBox(height: 2),
              Text(
                subtitle,
                style: TextStyle(
                  fontSize: 11.5,
                  color: selected
                      ? Colors.white.withValues(alpha: 0.9)
                      : AppColors.textMuted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
