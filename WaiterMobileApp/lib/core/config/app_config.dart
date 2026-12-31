import 'package:flutter/foundation.dart';

class AppConfig {
  static const String panelId = 'waiter';
  static const String panelName = 'Kalas Waiter Service';
  static const String brandTitle = 'Kalas Waiter';
  static const String brandSubtitle = 'Table & Order App';

  static const List<String> allowedRoles = [
    'WAITER',
    'HOTEL_MANAGER',
    'HOTEL_ADMIN',
  ];

  static const int idleTimeoutMinutes = 120;
  static const Duration apiTimeout = Duration(seconds: 20);
  static const Duration pollInterval = Duration(seconds: 8);

  /// Override at build/run time with:
  /// flutter run --dart-define=API_BASE_URL=http://192.168.1.50:8080
  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static String get defaultApiBaseUrl {
    if (_envApiBaseUrl.trim().isNotEmpty) {
      return _envApiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    }
    if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
      // 10.0.2.2 maps to host localhost on Android Emulator.
      // Physical devices can update the Server URL directly in-app on Login/Profile.
      return 'http://10.0.2.2:8080';
    }
    return 'http://localhost:8080';
  }

  static String deriveWsUrl(String apiBaseUrl) {
    final clean = apiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    if (clean.startsWith('https://')) {
      return '${clean.replaceFirst('https://', 'wss://')}/ws';
    }
    if (clean.startsWith('http://')) {
      return '${clean.replaceFirst('http://', 'ws://')}/ws';
    }
    return 'ws://$clean/ws';
  }
}
