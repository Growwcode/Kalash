import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/theme/app_theme.dart';
import '../core/utils/formatters.dart';
import '../providers/waiter_data_provider.dart';
import '../widgets/status_badge.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(waiterDataProvider);
    final notifier = ref.read(waiterDataProvider.notifier);
    final q = data.searchQuery.trim().toLowerCase();

    final calls = q.isEmpty
        ? data.waiterCalls
        : data.waiterCalls
            .where((c) => '${c.tableNumber ?? ''} ${c.seatLabel ?? ''}'
                .toLowerCase()
                .contains(q))
            .toList();

    final feed = q.isEmpty
        ? data.notifications
        : data.notifications
            .where((n) => n.text.toLowerCase().contains(q))
            .toList();

    return RefreshIndicator(
      onRefresh: () => notifier.loadData(),
      child: ListView(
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
                      const Text(
                        'Call Waiter',
                        style: TextStyle(
                          fontWeight: FontWeight.w700,
                          fontSize: 15,
                        ),
                      ),
                      Text(
                        '${calls.length} open',
                        style: const TextStyle(
                          color: AppColors.textMuted,
                          fontSize: 12.5,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  if (calls.isEmpty)
                    const Text(
                      'No open table calls right now.',
                      style: TextStyle(color: AppColors.textMuted),
                    )
                  else
                    for (final call in calls) ...[
                      const Divider(),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    call.seatLabel ??
                                        (call.tableNumber != null
                                            ? 'Table ${call.tableNumber}'
                                            : 'Table'),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 13.5,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    '${call.seatLabel ?? (call.tableNumber != null ? 'Table ${call.tableNumber}' : 'A table')} is calling you',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 14,
                                    ),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    formatTimeShort(call.createdAt),
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.textMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            StatusBadge(status: call.status),
                            const SizedBox(width: 8),
                            ElevatedButton(
                              onPressed: () async {
                                try {
                                  await notifier.ackWaiterCall(call);
                                } catch (e) {
                                  if (context.mounted) {
                                    ScaffoldMessenger.of(context).showSnackBar(
                                      SnackBar(content: Text(e.toString())),
                                    );
                                  }
                                }
                              },
                              child: const Text("I'm going"),
                            ),
                          ],
                        ),
                      ),
                    ],
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const Text(
                    'Live feed',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 15),
                  ),
                  const SizedBox(height: 10),
                  if (feed.isEmpty)
                    const Text(
                      'No new notifications yet. Calls and kitchen updates appear here in real time.',
                      style: TextStyle(color: AppColors.textMuted),
                    )
                  else
                    for (final n in feed) ...[
                      const Divider(),
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 8),
                        child: Row(
                          children: [
                            Expanded(
                              child: Text(
                                n.text,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                  fontSize: 13,
                                ),
                              ),
                            ),
                            Text(
                              formatTimeShort(n.time),
                              style: const TextStyle(
                                fontSize: 11.5,
                                color: AppColors.textMuted,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
