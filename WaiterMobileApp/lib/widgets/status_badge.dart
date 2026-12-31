import 'package:flutter/material.dart';
import '../core/theme/app_theme.dart';

class StatusBadge extends StatelessWidget {
  final String status;

  const StatusBadge({super.key, required this.status});

  @override
  Widget build(BuildContext context) {
    final s = status.toUpperCase();
    Color bg;
    Color fg;

    switch (s) {
      case 'READY':
      case 'SERVED':
      case 'PAID':
      case 'AVAILABLE':
      case 'OPEN':
      case 'ACTIVE':
        bg = AppColors.successSoft;
        fg = AppColors.success;
        break;
      case 'IN_KITCHEN':
      case 'IN_PROGRESS':
      case 'BILL_REQUESTED':
      case 'HOLD':
      case 'PENDING':
        bg = AppColors.warningSoft;
        fg = AppColors.warning;
        break;
      case 'CONFIRMED':
      case 'BILLED':
      case 'ACKNOWLEDGED':
      case 'OCCUPIED':
        bg = AppColors.infoSoft;
        fg = AppColors.info;
        break;
      case 'PENDING_WAITER':
      case 'CANCELLED':
        bg = AppColors.dangerSoft;
        fg = AppColors.danger;
        break;
      default:
        bg = AppColors.surfaceMuted;
        fg = AppColors.textMuted;
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        s.replaceAll('_', ' '),
        style: TextStyle(
          color: fg,
          fontSize: 10.5,
          fontWeight: FontWeight.w700,
          letterSpacing: 0.2,
        ),
      ),
    );
  }
}
