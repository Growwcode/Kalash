import 'dart:async';
import 'dart:convert';
import 'package:web_socket_channel/web_socket_channel.dart';
import '../core/config/app_config.dart';

class RealtimeMessage {
  final String eventId;
  final String eventType;
  final String aggregateType;
  final String aggregateId;
  final String branchId;
  final String occurredAt;
  final Map<String, dynamic> payload;

  const RealtimeMessage({
    required this.eventId,
    required this.eventType,
    required this.aggregateType,
    required this.aggregateId,
    required this.branchId,
    required this.occurredAt,
    required this.payload,
  });

  factory RealtimeMessage.fromJson(Map<String, dynamic> json) {
    return RealtimeMessage(
      eventId: json['eventId']?.toString() ?? '',
      eventType: json['eventType']?.toString() ?? '',
      aggregateType: json['aggregateType']?.toString() ?? '',
      aggregateId: json['aggregateId']?.toString() ?? '',
      branchId: json['branchId']?.toString() ?? '',
      occurredAt: json['occurredAt']?.toString() ?? DateTime.now().toIso8601String(),
      payload: (json['payload'] as Map<String, dynamic>?) ?? const {},
    );
  }
}

class StompRealtimeService {
  WebSocketChannel? _channel;
  StreamSubscription? _subscription;
  Timer? _reconnectTimer;
  bool _disposed = false;
  String? _lastKey;

  void Function(bool connected)? onConnectionChanged;
  void Function(RealtimeMessage message)? onEvent;

  void connect({
    required String apiBaseUrl,
    required String? accessToken,
    required String? branchId,
  }) {
    if (accessToken == null || accessToken.isEmpty || branchId == null || branchId.isEmpty) {
      disconnect();
      return;
    }

    final key = '$apiBaseUrl|$accessToken|$branchId';
    if (_lastKey == key && _channel != null) return;
    _lastKey = key;

    _cleanupSocket();
    _disposed = false;
    _openSocket(apiBaseUrl, accessToken, branchId);
  }

  void _openSocket(String apiBaseUrl, String accessToken, String branchId) {
    if (_disposed) return;
    final wsUrl = AppConfig.deriveWsUrl(apiBaseUrl);

    try {
      _channel = WebSocketChannel.connect(Uri.parse(wsUrl));
      _channel!.sink.add(
        'CONNECT\naccept-version:1.2\nhost:localhost\nAuthorization:Bearer $accessToken\nX-Branch-Id:$branchId\n\n\x00',
      );

      _subscription = _channel!.stream.listen(
        (raw) {
          final text = raw.toString();
          for (final frame in text.split('\x00')) {
            final trimmed = frame.trim();
            if (trimmed.isEmpty) continue;
            if (trimmed.startsWith('CONNECTED')) {
              onConnectionChanged?.call(true);
              const topics = ['orders', 'kitchen'];
              for (var i = 0; i < topics.length; i++) {
                _channel?.sink.add(
                  'SUBSCRIBE\nid:sub-$i\ndestination:/topic/branches/$branchId/${topics[i]}\n\n\x00',
                );
              }
            } else if (trimmed.startsWith('MESSAGE')) {
              final bodyIdx = trimmed.indexOf('\n\n');
              if (bodyIdx >= 0) {
                final body = trimmed.substring(bodyIdx + 2).trim();
                if (body.isNotEmpty) {
                  try {
                    final parsed = jsonDecode(body);
                    if (parsed is Map<String, dynamic>) {
                      onEvent?.call(RealtimeMessage.fromJson(parsed));
                    }
                  } catch (_) {
                    // ignore malformed frames
                  }
                }
              }
            }
          }
        },
        onError: (_) => _scheduleReconnect(apiBaseUrl, accessToken, branchId),
        onDone: () => _scheduleReconnect(apiBaseUrl, accessToken, branchId),
      );
    } catch (_) {
      _scheduleReconnect(apiBaseUrl, accessToken, branchId);
    }
  }

  void _scheduleReconnect(String apiBaseUrl, String accessToken, String branchId) {
    onConnectionChanged?.call(false);
    _cleanupSocket();
    if (_disposed) return;
    _reconnectTimer?.cancel();
    _reconnectTimer = Timer(const Duration(seconds: 4), () {
      _openSocket(apiBaseUrl, accessToken, branchId);
    });
  }

  void _cleanupSocket() {
    _reconnectTimer?.cancel();
    _reconnectTimer = null;
    _subscription?.cancel();
    _subscription = null;
    try {
      _channel?.sink.close();
    } catch (_) {}
    _channel = null;
  }

  void disconnect() {
    _disposed = true;
    _lastKey = null;
    onConnectionChanged?.call(false);
    _cleanupSocket();
  }
}
