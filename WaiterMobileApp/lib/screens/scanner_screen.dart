import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import '../core/theme/app_theme.dart';
import '../models/order_models.dart';
import '../models/table_models.dart';
import '../providers/waiter_data_provider.dart';

class ScannerScreen extends ConsumerStatefulWidget {
  const ScannerScreen({super.key});

  @override
  ConsumerState<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends ConsumerState<ScannerScreen> {
  final TextEditingController _manualCtrl = TextEditingController();
  MobileScannerController? _scannerCtrl;
  bool _cameraEnabled = false;
  String? _cameraError;
  DateTime? _lastScanAt;

  @override
  void initState() {
    super.initState();
    if (!kIsWeb &&
        (defaultTargetPlatform == TargetPlatform.android ||
            defaultTargetPlatform == TargetPlatform.iOS)) {
      _scannerCtrl = MobileScannerController(
        detectionSpeed: DetectionSpeed.noDuplicates,
      );
      _cameraEnabled = true;
    } else {
      _cameraError =
          'Camera QR scanning is available on mobile devices. Use table code below.';
    }
  }

  @override
  void dispose() {
    _scannerCtrl?.dispose();
    _manualCtrl.dispose();
    super.dispose();
  }

  void _resolveQrValue(String raw) {
    final text = raw.trim();
    if (text.isEmpty) return;

    final now = DateTime.now();
    if (_lastScanAt != null &&
        now.difference(_lastScanAt!).inMilliseconds < 1200) {
      return;
    }
    _lastScanAt = now;

    final data = ref.read(waiterDataProvider);
    final tables = data.tables;
    final orders = data.orders;

    var tableIdMatch = '';
    var tableNumMatch = text;

    final uri = Uri.tryParse(text);
    if (uri != null && uri.hasQuery) {
      tableIdMatch = uri.queryParameters['tableId'] ?? '';
      final tParam =
          uri.queryParameters['table'] ?? uri.queryParameters['tableNumber'] ?? '';
      if (tParam.isNotEmpty) tableNumMatch = tParam;
    }

    DiningTableDto? found;
    if (tableIdMatch.isNotEmpty) {
      for (final t in tables) {
        if (t.id == tableIdMatch) {
          found = t;
          break;
        }
      }
    }
    found ??= tables.cast<DiningTableDto?>().firstWhere(
          (t) => t?.id == text,
          orElse: () => null,
        );
    found ??= tables.cast<DiningTableDto?>().firstWhere(
          (t) => t?.tableNumber.toLowerCase() == tableNumMatch.toLowerCase(),
          orElse: () => null,
        );

    if (found == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('No table matched "$text"')),
      );
      return;
    }

    OrderDto? activeOrder;
    for (final o in orders) {
      if (o.tableId == found.id &&
          !['PAID', 'CANCELLED', 'HOLD'].contains(o.status) &&
          o.chairNumbers.isEmpty) {
        activeOrder = o;
        break;
      }
    }

    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text('Opened Table ${found.tableNumber}')),
    );
    ref.read(waiterDataProvider.notifier).selectTableForOrder(
          tableId: found.id,
          existingOrder: activeOrder,
        );
    context.go('/new-order');
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(waiterDataProvider);

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Row(
                      children: [
                        Icon(Icons.qr_code_scanner, size: 18),
                        SizedBox(width: 6),
                        Text(
                          'Scan Table QR',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 15,
                          ),
                        ),
                      ],
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 8,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: _cameraEnabled
                            ? AppColors.successSoft
                            : AppColors.surfaceMuted,
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(
                            _cameraEnabled
                                ? Icons.videocam_outlined
                                : Icons.videocam_off_outlined,
                            size: 13,
                            color: _cameraEnabled
                                ? AppColors.success
                                : AppColors.textMuted,
                          ),
                          const SizedBox(width: 4),
                          Text(
                            _cameraEnabled ? 'Camera Live' : 'Manual Mode',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: _cameraEnabled
                                  ? AppColors.success
                                  : AppColors.textMuted,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                ClipRRect(
                  borderRadius: BorderRadius.circular(10),
                  child: Container(
                    height: 240,
                    color: const Color(0xFF111827),
                    child: _cameraEnabled && _scannerCtrl != null
                        ? Stack(
                            fit: StackFit.expand,
                            children: [
                              MobileScanner(
                                controller: _scannerCtrl!,
                                onDetect: (capture) {
                                  for (final code in capture.barcodes) {
                                    final val = code.rawValue;
                                    if (val != null && val.isNotEmpty) {
                                      _resolveQrValue(val);
                                      break;
                                    }
                                  }
                                },
                                errorBuilder: (_, err) => Center(
                                  child: Padding(
                                    padding: const EdgeInsets.all(16),
                                    child: Text(
                                      err.errorDetails?.message ??
                                          'Camera unavailable. Enter table code below.',
                                      textAlign: TextAlign.center,
                                      style: const TextStyle(
                                        color: Colors.white70,
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                              Center(
                                child: Container(
                                  width: 170,
                                  height: 170,
                                  decoration: BoxDecoration(
                                    border: Border.all(
                                      color: AppColors.primary,
                                      width: 2.5,
                                    ),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                ),
                              ),
                            ],
                          )
                        : Center(
                            child: Padding(
                              padding: const EdgeInsets.all(16),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  const Icon(
                                    Icons.qr_code_2,
                                    size: 46,
                                    color: Colors.white54,
                                  ),
                                  const SizedBox(height: 8),
                                  Text(
                                    _cameraError ?? 'Manual QR mode',
                                    textAlign: TextAlign.center,
                                    style: const TextStyle(
                                      color: Colors.white70,
                                      fontSize: 12.5,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _manualCtrl,
                        decoration: const InputDecoration(
                          hintText: 'Enter table no. or QR code…',
                        ),
                        onSubmitted: _resolveQrValue,
                      ),
                    ),
                    const SizedBox(width: 8),
                    SizedBox(
                      height: 44,
                      child: ElevatedButton(
                        onPressed: () => _resolveQrValue(_manualCtrl.text),
                        child: const Text('Open'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'Quick Select Table',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13.5),
                ),
                const SizedBox(height: 10),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: data.tables
                      .map(
                        (t) => OutlinedButton(
                          onPressed: () => _resolveQrValue(t.id),
                          child: Text('T${t.tableNumber}'),
                        ),
                      )
                      .toList(),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
