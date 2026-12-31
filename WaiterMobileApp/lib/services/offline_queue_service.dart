import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../models/order_models.dart';
import 'api_client.dart';

class OfflineQueueResult<T> {
  final bool synced;
  final T? data;
  final OfflineQueuedCommand? queuedCommand;

  const OfflineQueueResult({
    required this.synced,
    this.data,
    this.queuedCommand,
  });
}

class OfflineQueueService {
  static const _storageKey = 'kalas:waiter:outbox';
  final KalasApiClient api;

  OfflineQueueService(this.api);

  Future<List<OfflineQueuedCommand>> loadQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final raw = prefs.getString(_storageKey);
    if (raw == null || raw.isEmpty) return [];
    try {
      final list = jsonDecode(raw);
      if (list is List) {
        return list
            .whereType<Map<String, dynamic>>()
            .map(OfflineQueuedCommand.fromJson)
            .toList();
      }
    } catch (_) {}
    return [];
  }

  Future<void> saveQueue(List<OfflineQueuedCommand> queue) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _storageKey,
      jsonEncode(queue.map((e) => e.toJson()).toList()),
    );
  }

  Future<OfflineQueueResult<T>> executeOrQueue<T>({
    required String endpoint,
    String method = 'POST',
    required Map<String, dynamic> payload,
    required String description,
  }) async {
    final idempotencyKey = api.createIdempotencyKey('offline');
    try {
      final res = await api.request<T>(
        endpoint,
        method: method,
        data: payload,
        idempotencyKey: idempotencyKey,
      );
      return OfflineQueueResult(synced: true, data: res);
    } on ApiClientError catch (e) {
      if (!e.isNetworkError && e.status > 0 && e.status < 500) {
        rethrow;
      }
      final current = await loadQueue();
      final cmd = OfflineQueuedCommand(
        commandId: api.createIdempotencyKey('cmd'),
        idempotencyKey: idempotencyKey,
        endpoint: endpoint,
        method: method,
        payload: payload,
        description: description,
        createdAtDevice: DateTime.now().toIso8601String(),
        attempts: 1,
        status: 'QUEUED',
        lastError: e.message,
      );
      await saveQueue([...current, cmd]);
      return OfflineQueueResult(synced: false, queuedCommand: cmd);
    }
  }

  Future<({int flushed, int remaining})> flushQueue() async {
    final queue = await loadQueue();
    if (queue.isEmpty) return (flushed: 0, remaining: 0);

    var flushed = 0;
    final remaining = <OfflineQueuedCommand>[];

    for (final cmd in queue) {
      try {
        await api.request<dynamic>(
          cmd.endpoint,
          method: cmd.method,
          data: cmd.payload,
          idempotencyKey: cmd.idempotencyKey,
        );
        flushed++;
      } on ApiClientError catch (e) {
        remaining.add(
          cmd.copyWith(
            attempts: cmd.attempts + 1,
            status: !e.isNetworkError && e.status >= 400 && e.status < 500
                ? 'FAILED'
                : 'QUEUED',
            lastError: e.message,
          ),
        );
      } catch (e) {
        remaining.add(
          cmd.copyWith(
            attempts: cmd.attempts + 1,
            status: 'QUEUED',
            lastError: e.toString(),
          ),
        );
      }
    }

    await saveQueue(remaining);
    return (flushed: flushed, remaining: remaining.length);
  }
}
