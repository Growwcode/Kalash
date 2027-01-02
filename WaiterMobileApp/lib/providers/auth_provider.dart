import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/config/app_config.dart';
import '../models/auth_models.dart';
import '../services/api_client.dart';
import '../services/token_storage.dart';

class AuthState {
  final String serverUrl;
  final UserProfileDto? user;
  final bool loading;
  final List<BranchDto> branches;
  final String activeBranchId;
  final String? accessToken;

  const AuthState({
    required this.serverUrl,
    this.user,
    this.loading = true,
    this.branches = const [],
    this.activeBranchId = '',
    this.accessToken,
  });

  AuthState copyWith({
    String? serverUrl,
    UserProfileDto? user,
    bool clearUser = false,
    bool? loading,
    List<BranchDto>? branches,
    String? activeBranchId,
    String? accessToken,
    bool clearAccessToken = false,
  }) {
    return AuthState(
      serverUrl: serverUrl ?? this.serverUrl,
      user: clearUser ? null : (user ?? this.user),
      loading: loading ?? this.loading,
      branches: branches ?? this.branches,
      activeBranchId: activeBranchId ?? this.activeBranchId,
      accessToken: clearAccessToken ? null : (accessToken ?? this.accessToken),
    );
  }
}

final tokenStorageProvider = Provider<SecureTokenStorage>((ref) {
  return SecureTokenStorage();
});

final apiClientProvider = Provider<KalasApiClient>((ref) {
  final storage = ref.watch(tokenStorageProvider);
  return KalasApiClient(
    baseUrl: AppConfig.defaultApiBaseUrl,
    tokenStorage: storage,
    onUnauthorized: () {
      ref.read(authProvider.notifier).handleUnauthorized();
    },
  );
});

final authProvider = NotifierProvider<AuthNotifier, AuthState>(AuthNotifier.new);

class AuthNotifier extends Notifier<AuthState> {
  static const _serverUrlKey = 'kalas:waiter:server_url';
  static const _branchKey = 'kalas:waiter:branch';

  @override
  AuthState build() {
    Future.microtask(_init);
    return AuthState(serverUrl: AppConfig.defaultApiBaseUrl, loading: true);
  }

  KalasApiClient get _api => ref.read(apiClientProvider);
  SecureTokenStorage get _storage => ref.read(tokenStorageProvider);

  Future<bool> _isLocalUsbBackendReachable() async {
    try {
      final probe = Dio(
        BaseOptions(
          connectTimeout: const Duration(milliseconds: 1200),
          receiveTimeout: const Duration(milliseconds: 1200),
        ),
      );
      final res = await probe.get<dynamic>(
        '${AppConfig.localUsbApiBaseUrl}/api/v1/health',
      );
      return (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 500;
    } catch (_) {
      return false;
    }
  }

  Future<String> _resolveAutoBackendUrl(SharedPreferences prefs) async {
    if (AppConfig.hasEnvOverride) {
      return AppConfig.defaultApiBaseUrl;
    }
    final localReachable = await _isLocalUsbBackendReachable();
    if (localReachable) {
      return AppConfig.localUsbApiBaseUrl;
    }
    final savedUrl = prefs.getString(_serverUrlKey)?.trim();
    if (savedUrl != null &&
        savedUrl.isNotEmpty &&
        savedUrl != 'http://10.0.2.2:8080' &&
        savedUrl != AppConfig.localUsbApiBaseUrl) {
      return savedUrl;
    }
    return AppConfig.cloudApiBaseUrl;
  }

  Future<void> _init() async {
    final prefs = await SharedPreferences.getInstance();
    final effectiveUrl = await _resolveAutoBackendUrl(prefs);

    _api.setBaseUrl(effectiveUrl);
    state = state.copyWith(serverUrl: effectiveUrl);
    await refreshProfile();
  }

  void handleUnauthorized() {
    state = state.copyWith(
      clearUser: true,
      clearAccessToken: true,
      branches: const [],
      loading: false,
    );
  }

  Future<void> setServerUrl(String url) async {
    final clean = url.trim().replaceAll(RegExp(r'/+$'), '');
    if (clean.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_serverUrlKey, clean);
    _api.setBaseUrl(clean);
    state = state.copyWith(serverUrl: clean);
  }

  Future<void> setActiveBranchId(String branchId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_branchKey, branchId);
    state = state.copyWith(activeBranchId: branchId);
  }

  Future<void> _loadBranches(UserProfileDto profile) async {
    if (profile.platformUser || profile.activeRole == 'CUSTOMER') {
      state = state.copyWith(branches: const []);
      return;
    }
    try {
      final raw = await _api.get<List<dynamic>>('/api/v1/branches');
      final list = raw
          .whereType<Map<String, dynamic>>()
          .map(BranchDto.fromJson)
          .toList();
      if (list.isNotEmpty) {
        final prefs = await SharedPreferences.getInstance();
        final stored = prefs.getString(_branchKey);
        final valid = list.firstWhere(
          (b) => b.id == stored,
          orElse: () => list.firstWhere(
            (b) => b.id == profile.activeBranchId,
            orElse: () => list.first,
          ),
        );
        await prefs.setString(_branchKey, valid.id);
        state = state.copyWith(branches: list, activeBranchId: valid.id);
      } else {
        state = state.copyWith(branches: const []);
      }
    } catch (_) {
      // ignore if role does not use branches
    }
  }

  Future<void> refreshProfile() async {
    final token = await _storage.getAccessToken();
    if (token == null || token.isEmpty) {
      state = state.copyWith(
        clearUser: true,
        clearAccessToken: true,
        loading: false,
      );
      return;
    }
    try {
      final raw = await _api.get<Map<String, dynamic>>('/api/v1/auth/me');
      final profile = UserProfileDto.fromJson(raw);
      if (!AppConfig.allowedRoles.contains(profile.activeRole)) {
        await _storage.clear();
        state = state.copyWith(
          clearUser: true,
          clearAccessToken: true,
          loading: false,
        );
      } else {
        state = state.copyWith(
          user: profile,
          accessToken: token,
          loading: false,
        );
        await _loadBranches(profile);
      }
    } catch (_) {
      await _storage.clear();
      state = state.copyWith(
        clearUser: true,
        clearAccessToken: true,
        loading: false,
      );
    }
  }

  Future<UserProfileDto> login(String email, String password) async {
    if (!AppConfig.hasEnvOverride) {
      final prefs = await SharedPreferences.getInstance();
      final resolved = await _resolveAutoBackendUrl(prefs);
      if (resolved != state.serverUrl) {
        _api.setBaseUrl(resolved);
        state = state.copyWith(serverUrl: resolved);
      }
    }
    final raw = await _api.post<Map<String, dynamic>>(
      '/api/v1/auth/login',
      {
        'email': email.trim(),
        'password': password,
        'deviceId': '${AppConfig.panelId}-mobile',
      },
    );
    final tokens = AuthTokensDto.fromJson(raw);
    if (!AppConfig.allowedRoles.contains(tokens.user.activeRole)) {
      throw ApiClientError(
        'Account role ${tokens.user.activeRole} is not authorized for this panel.',
        status: 403,
        code: 'PANEL_ROLE_MISMATCH',
      );
    }
    await _storage.setTokens(tokens.accessToken, tokens.refreshToken);
    state = state.copyWith(
      user: tokens.user,
      accessToken: tokens.accessToken,
      loading: false,
    );
    await _loadBranches(tokens.user);
    return tokens.user;
  }

  Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    await _api.post<dynamic>('/api/v1/auth/change-password', {
      'currentPassword': currentPassword,
      'newPassword': newPassword,
    });
  }

  Future<void> logout() async {
    try {
      final refreshToken = await _storage.getRefreshToken();
      await _api.post<dynamic>('/api/v1/auth/logout', {
        'refreshToken': refreshToken,
      });
    } catch (_) {}
    await _storage.clear();
    state = state.copyWith(
      clearUser: true,
      clearAccessToken: true,
      branches: const [],
      activeBranchId: '',
    );
  }
}
