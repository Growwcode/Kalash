import 'dart:async';
import 'package:dio/dio.dart';
import 'package:uuid/uuid.dart';
import '../core/config/app_config.dart';
import 'token_storage.dart';

class ApiClientError implements Exception {
  final String message;
  final int status;
  final String code;
  final String? requestId;
  final bool isNetworkError;

  const ApiClientError(
    this.message, {
    required this.status,
    required this.code,
    this.requestId,
    this.isNetworkError = false,
  });

  @override
  String toString() => message;
}

class KalasApiClient {
  final SecureTokenStorage tokenStorage;
  final void Function()? onUnauthorized;
  final Dio _dio;
  final Uuid _uuid = const Uuid();
  String _baseUrl;
  Future<bool>? _refreshFuture;

  KalasApiClient({
    required String baseUrl,
    required this.tokenStorage,
    this.onUnauthorized,
  })  : _baseUrl = baseUrl.replaceAll(RegExp(r'/+$'), ''),
        _dio = Dio(
          BaseOptions(
            baseUrl: baseUrl.replaceAll(RegExp(r'/+$'), ''),
            connectTimeout: AppConfig.apiTimeout,
            receiveTimeout: AppConfig.apiTimeout,
            sendTimeout: AppConfig.apiTimeout,
            headers: {
              'Content-Type': 'application/json',
              'X-Panel-Id': AppConfig.panelId,
            },
          ),
        );

  String get baseUrl => _baseUrl;

  void setBaseUrl(String nextUrl) {
    _baseUrl = nextUrl.trim().replaceAll(RegExp(r'/+$'), '');
    _dio.options.baseUrl = _baseUrl;
  }

  String createIdempotencyKey([String prefix = 'waiter']) {
    return '$prefix-${_uuid.v4()}';
  }

  Future<T> request<T>(
    String path, {
    String method = 'GET',
    dynamic data,
    String? idempotencyKey,
    bool skipAuth = false,
    bool isRetry = false,
  }) async {
    final headers = <String, dynamic>{
      'X-Panel-Id': AppConfig.panelId,
    };
    if (idempotencyKey != null && idempotencyKey.isNotEmpty) {
      headers['X-Idempotency-Key'] = idempotencyKey;
    }
    if (!skipAuth) {
      final token = await tokenStorage.getAccessToken();
      if (token != null && token.isNotEmpty) {
        headers['Authorization'] = 'Bearer $token';
      }
    }

    try {
      final response = await _dio.request<dynamic>(
        path,
        data: data,
        options: Options(method: method, headers: headers),
      );
      final body = response.data;
      if (body is Map<String, dynamic> && body.containsKey('data')) {
        return body['data'] as T;
      }
      return body as T;
    } on DioException catch (e) {
      final status = e.response?.statusCode ?? 0;
      if (status == 401 && !skipAuth && !isRetry && !path.contains('/auth/refresh')) {
        final refreshed = await _tryRefresh();
        if (refreshed) {
          return request<T>(
            path,
            method: method,
            data: data,
            idempotencyKey: idempotencyKey,
            skipAuth: skipAuth,
            isRetry: true,
          );
        }
        onUnauthorized?.call();
      }

      if (e.type == DioExceptionType.connectionError ||
          e.type == DioExceptionType.connectionTimeout ||
          e.type == DioExceptionType.receiveTimeout ||
          e.type == DioExceptionType.sendTimeout ||
          status == 0) {
        throw ApiClientError(
          'Unable to reach server at $_baseUrl',
          status: 0,
          code: 'NETWORK_ERROR',
          isNetworkError: true,
        );
      }

      final respData = e.response?.data;
      if (respData is Map<String, dynamic> && respData['error'] is Map<String, dynamic>) {
        final err = respData['error'] as Map<String, dynamic>;
        throw ApiClientError(
          err['message']?.toString() ?? 'Request failed ($status)',
          status: status,
          code: err['code']?.toString() ?? 'API_ERROR',
          requestId: err['requestId']?.toString(),
        );
      }

      throw ApiClientError(
        e.message ?? 'Request failed ($status)',
        status: status,
        code: 'HTTP_$status',
      );
    }
  }

  Future<bool> _tryRefresh() async {
    if (_refreshFuture != null) return _refreshFuture!;
    final completer = Completer<bool>();
    _refreshFuture = completer.future;

    try {
      final refreshToken = await tokenStorage.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        await tokenStorage.clear();
        completer.complete(false);
        return false;
      }
      final resp = await _dio.post<dynamic>(
        '/api/v1/auth/refresh',
        data: {'refreshToken': refreshToken},
        options: Options(headers: {'X-Panel-Id': AppConfig.panelId}),
      );
      final body = resp.data;
      if (body is Map<String, dynamic> && body['data'] is Map<String, dynamic>) {
        final tokens = body['data'] as Map<String, dynamic>;
        final nextAccess = tokens['accessToken']?.toString() ?? '';
        final nextRefresh = tokens['refreshToken']?.toString() ?? '';
        if (nextAccess.isNotEmpty && nextRefresh.isNotEmpty) {
          await tokenStorage.setTokens(nextAccess, nextRefresh);
          completer.complete(true);
          return true;
        }
      }
      await tokenStorage.clear();
      completer.complete(false);
      return false;
    } catch (_) {
      await tokenStorage.clear();
      completer.complete(false);
      return false;
    } finally {
      _refreshFuture = null;
    }
  }

  Future<T> get<T>(String path) => request<T>(path, method: 'GET');

  Future<T> post<T>(String path, [dynamic data, String? idempotencyKey]) =>
      request<T>(path, method: 'POST', data: data, idempotencyKey: idempotencyKey);

  Future<T> patch<T>(String path, [dynamic data, String? idempotencyKey]) =>
      request<T>(path, method: 'PATCH', data: data, idempotencyKey: idempotencyKey);
}
