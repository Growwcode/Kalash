import 'package:intl/intl.dart';

String formatMoneyMinor(int? amountMinor, [String currency = 'INR']) {
  final safeMinor = amountMinor ?? 0;
  final major = safeMinor / 100.0;
  try {
    final locale = currency == 'INR' ? 'en_IN' : 'en_US';
    final symbol = currency == 'INR' ? '₹' : '$currency ';
    return NumberFormat.currency(
      locale: locale,
      symbol: symbol,
      decimalDigits: 2,
    ).format(major);
  } catch (_) {
    return '$currency ${major.toStringAsFixed(2)}';
  }
}

String formatTimeShort(String? iso) {
  if (iso == null || iso.isEmpty) return '';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return iso;
  return DateFormat('hh:mm:ss a').format(dt);
}
