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

  static const String localUsbApiBaseUrl = 'http://127.0.0.1:8080';
  static const String cloudApiBaseUrl = 'https://api.growwcode.com';

  /// Override at build/run time with:
  /// flutter run --dart-define=API_BASE_URL=http://127.0.0.1:8080
  static const String _envApiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: '',
  );

  static bool get hasEnvOverride => _envApiBaseUrl.trim().isNotEmpty;

  static String get defaultApiBaseUrl {
    if (hasEnvOverride) {
      return _envApiBaseUrl.trim().replaceAll(RegExp(r'/+$'), '');
    }
    return cloudApiBaseUrl;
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
