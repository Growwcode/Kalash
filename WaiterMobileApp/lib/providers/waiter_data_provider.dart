import 'dart:async';
import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../core/config/app_config.dart';
import '../models/menu_models.dart';
import '../models/order_models.dart';
import '../models/table_models.dart';
import '../services/api_client.dart';
import '../services/offline_queue_service.dart';
import '../services/realtime_service.dart';
import 'auth_provider.dart';

class ToastEvent {
  final String message;
  final String kind; // 'info' | 'success' | 'error'
  final String? navigateTo;

  const ToastEvent(this.message, {this.kind = 'info', this.navigateTo});
}

class WaiterDataState {
  final List<DiningTableDto> tables;
  final List<MenuCategoryDto> categories;
  final List<MenuItemDto> menuItems;
  final List<OrderDto> orders;
  final List<WaiterCallDto> waiterCalls;
  final List<NotificationFeedItem> notifications;
  final List<OfflineQueuedCommand> offlineQueue;
  final String selectedTableId;
  final List<int> selectedChairNumbers;
  final OrderDto? addToOrderTarget;
  final List<WaiterDraftLine> draftLines;
  final String searchQuery;
  final bool wsConnected;
  final bool loading;

  const WaiterDataState({
    this.tables = const [],
    this.categories = const [],
    this.menuItems = const [],
    this.orders = const [],
    this.waiterCalls = const [],
    this.notifications = const [],
    this.offlineQueue = const [],
    this.selectedTableId = '',
    this.selectedChairNumbers = const [],
    this.addToOrderTarget,
    this.draftLines = const [],
    this.searchQuery = '',
    this.wsConnected = false,
    this.loading = false,
  });

  WaiterDataState copyWith({
    List<DiningTableDto>? tables,
    List<MenuCategoryDto>? categories,
    List<MenuItemDto>? menuItems,
    List<OrderDto>? orders,
    List<WaiterCallDto>? waiterCalls,
    List<NotificationFeedItem>? notifications,
    List<OfflineQueuedCommand>? offlineQueue,
    String? selectedTableId,
    List<int>? selectedChairNumbers,
    OrderDto? addToOrderTarget,
    bool clearAddToOrderTarget = false,
    List<WaiterDraftLine>? draftLines,
    String? searchQuery,
    bool? wsConnected,
    bool? loading,
  }) {
    return WaiterDataState(
      tables: tables ?? this.tables,
      categories: categories ?? this.categories,
      menuItems: menuItems ?? this.menuItems,
      orders: orders ?? this.orders,
      waiterCalls: waiterCalls ?? this.waiterCalls,
      notifications: notifications ?? this.notifications,
      offlineQueue: offlineQueue ?? this.offlineQueue,
      selectedTableId: selectedTableId ?? this.selectedTableId,
      selectedChairNumbers: selectedChairNumbers ?? this.selectedChairNumbers,
      addToOrderTarget: clearAddToOrderTarget
          ? null
          : (addToOrderTarget ?? this.addToOrderTarget),
      draftLines: draftLines ?? this.draftLines,
      searchQuery: searchQuery ?? this.searchQuery,
      wsConnected: wsConnected ?? this.wsConnected,
      loading: loading ?? this.loading,
    );
  }
}

final offlineQueueServiceProvider = Provider<OfflineQueueService>((ref) {
  return OfflineQueueService(ref.watch(apiClientProvider));
});

final waiterDataProvider =
    NotifierProvider<WaiterDataNotifier, WaiterDataState>(WaiterDataNotifier.new);

class WaiterDataNotifier extends Notifier<WaiterDataState> {
  static const _draftKey = 'kalas:waiter:draft';
  final StompRealtimeService _realtime = StompRealtimeService();
  final StreamController<ToastEvent> _toastController =
      StreamController<ToastEvent>.broadcast();
  Timer? _pollTimer;

  Stream<ToastEvent> get toastStream => _toastController.stream;

  KalasApiClient get _api => ref.read(apiClientProvider);
  OfflineQueueService get _offline => ref.read(offlineQueueServiceProvider);

  @override
  WaiterDataState build() {
    ref.onDispose(() {
      _pollTimer?.cancel();
      _realtime.disconnect();
      _toastController.close();
    });

    _realtime.onConnectionChanged = (connected) {
      state = state.copyWith(wsConnected: connected);
    };
    _realtime.onEvent = _handleRealtimeEvent;

    ref.listen<AuthState>(authProvider, (prev, next) {
      final prevKey = '${prev?.user?.id}|${prev?.activeBranchId}|${prev?.serverUrl}';
      final nextKey = '${next.user?.id}|${next.activeBranchId}|${next.serverUrl}';
      if (prevKey != nextKey) {
        _onAuthOrBranchChanged(next);
      }
    });

    Future.microtask(() async {
      await _loadPersistedDraftAndQueue();
      _onAuthOrBranchChanged(ref.read(authProvider));
    });

    return const WaiterDataState();
  }

  Future<void> _loadPersistedDraftAndQueue() async {
    final prefs = await SharedPreferences.getInstance();
    final rawDraft = prefs.getString(_draftKey);
    List<WaiterDraftLine> draft = [];
    if (rawDraft != null && rawDraft.isNotEmpty) {
      try {
        final decoded = jsonDecode(rawDraft);
        if (decoded is List) {
          draft = decoded
              .whereType<Map<String, dynamic>>()
              .map(WaiterDraftLine.fromJson)
              .toList();
        }
      } catch (_) {}
    }
    final queue = await _offline.loadQueue();
    state = state.copyWith(draftLines: draft, offlineQueue: queue);
  }

  Future<void> _persistDraft(List<WaiterDraftLine> draft) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(
      _draftKey,
      jsonEncode(draft.map((e) => e.toJson()).toList()),
    );
  }

  void _onAuthOrBranchChanged(AuthState auth) {
    _pollTimer?.cancel();
    if (auth.user == null || auth.activeBranchId.isEmpty) {
      _realtime.disconnect();
      state = state.copyWith(
        tables: const [],
        orders: const [],
        waiterCalls: const [],
        wsConnected: false,
      );
      return;
    }

    _realtime.connect(
      apiBaseUrl: auth.serverUrl,
      accessToken: auth.accessToken,
      branchId: auth.activeBranchId,
    );

    loadData();
    _pollTimer = Timer.periodic(AppConfig.pollInterval, (_) {
      loadData(silent: true);
    });
  }

  void _handleRealtimeEvent(RealtimeMessage msg) {
    if (msg.eventType == 'WaiterCalled') {
      final seat = msg.payload['seatLabel']?.toString() ??
          (msg.payload['tableNumber'] != null
              ? 'Table ${msg.payload['tableNumber']}'
              : 'A table');
      final text = '$seat is calling you';
      state = state.copyWith(
        notifications: [
          NotificationFeedItem(
            id: msg.eventId,
            text: text,
            time: msg.occurredAt,
            kind: 'call',
          ),
          ...state.notifications.take(20),
        ],
      );
      _toastController.add(
        ToastEvent(text, kind: 'info', navigateTo: '/notifications'),
      );
    } else if (msg.eventType == 'OrderCreated' &&
        (msg.payload['status']?.toString() ?? '') == 'PENDING_WAITER') {
      final tableNum = msg.payload['tableNumber']?.toString();
      final table = tableNum != null ? ' · Table $tableNum' : '';
      final orderNum = msg.payload['orderNumber']?.toString() ?? '';
      final text = 'New customer order $orderNum$table — confirm to send kitchen';
      state = state.copyWith(
        notifications: [
          NotificationFeedItem(
            id: msg.eventId,
            text: text,
            time: msg.occurredAt,
            kind: 'order',
          ),
          ...state.notifications.take(20),
        ],
      );
      _toastController.add(ToastEvent(text, kind: 'info'));
    } else if (msg.eventType == 'KitchenItemReady' ||
        msg.eventType == 'KitchenTicketCompleted') {
      final refNum = msg.payload['orderNumber']?.toString() ??
          msg.payload['ticketNumber']?.toString() ??
          msg.aggregateId;
      final text = 'Kitchen ready: $refNum';
      state = state.copyWith(
        notifications: [
          NotificationFeedItem(
            id: msg.eventId,
            text: text,
            time: msg.occurredAt,
            kind: 'kitchen',
          ),
          ...state.notifications.take(20),
        ],
      );
      _toastController.add(ToastEvent(text, kind: 'success'));
    }
    loadData(silent: true);
  }

  Future<void> loadData({bool silent = false}) async {
    final auth = ref.read(authProvider);
    if (auth.user == null || auth.activeBranchId.isEmpty) return;

    if (!silent) {
      state = state.copyWith(loading: true);
    }

    try {
      final branchId = auth.activeBranchId;
      final results = await Future.wait([
        _api.get<List<dynamic>>('/api/v1/waiter/tables?branchId=$branchId'),
        _api.get<List<dynamic>>('/api/v1/menu/categories'),
        _api.get<List<dynamic>>('/api/v1/menu/items'),
        _api.get<List<dynamic>>('/api/v1/orders/assigned?branchId=$branchId'),
        _api.get<List<dynamic>>('/api/v1/waiter/calls?branchId=$branchId'),
      ]);

      final tables = results[0]
          .whereType<Map<String, dynamic>>()
          .map(DiningTableDto.fromJson)
          .toList();
      final categories = results[1]
          .whereType<Map<String, dynamic>>()
          .map(MenuCategoryDto.fromJson)
          .toList();
      final menuItems = results[2]
          .whereType<Map<String, dynamic>>()
          .map(MenuItemDto.fromJson)
          .toList();
      final orders = results[3]
          .whereType<Map<String, dynamic>>()
          .map(OrderDto.fromJson)
          .toList();
      final calls = results[4]
          .whereType<Map<String, dynamic>>()
          .map(WaiterCallDto.fromJson)
          .toList();

      var selectedTableId = state.selectedTableId;
      if (selectedTableId.isEmpty && tables.isNotEmpty) {
        final avail = tables.firstWhere(
          (t) => t.status == 'AVAILABLE',
          orElse: () => tables.first,
        );
        selectedTableId = avail.id;
      }

      state = state.copyWith(
        tables: tables,
        categories: categories,
        menuItems: menuItems,
        orders: orders,
        waiterCalls: calls,
        selectedTableId: selectedTableId,
        loading: false,
      );
    } catch (e) {
      state = state.copyWith(loading: false);
      if (!silent) {
        _toastController.add(
          ToastEvent(e.toString(), kind: 'error'),
        );
      }
    }
  }

  void setSearchQuery(String q) => state = state.copyWith(searchQuery: q);

  void selectTableForOrder({
    required String tableId,
    OrderDto? existingOrder,
    List<int> chairNumbers = const [],
  }) {
    state = state.copyWith(
      searchQuery: '',
      selectedTableId: tableId,
      selectedChairNumbers: chairNumbers,
      addToOrderTarget: existingOrder,
      clearAddToOrderTarget: existingOrder == null,
    );
  }

  void setSelectedTableId(String tableId) {
    state = state.copyWith(
      selectedTableId: tableId,
      selectedChairNumbers: const [],
    );
  }

  void setSelectedChairs(List<int> chairs) {
    state = state.copyWith(selectedChairNumbers: chairs);
  }

  void clearAddToOrderTarget() {
    state = state.copyWith(clearAddToOrderTarget: true);
  }

  void addSimpleMenuItem(MenuItemDto item) {
    if (!item.available) return;
    final list = [...state.draftLines];
    final idx = list.indexWhere(
      (p) =>
          p.menuItem.id == item.id &&
          p.variantId == null &&
          p.modifierIds.isEmpty &&
          p.notes.isEmpty,
    );
    if (idx >= 0) {
      list[idx] = list[idx].copyWith(quantity: list[idx].quantity + 1);
    } else {
      list.add(
        WaiterDraftLine(
          id: 'wl-${DateTime.now().microsecondsSinceEpoch}',
          menuItem: item,
          modifierIds: const [],
          addonNames: const [],
          unitPriceMinor: item.basePriceMinor,
          quantity: 1,
          notes: '',
        ),
      );
    }
    state = state.copyWith(draftLines: list);
    _persistDraft(list);
  }

  void addCustomizedLine(WaiterDraftLine line) {
    final list = [...state.draftLines, line];
    state = state.copyWith(draftLines: list);
    _persistDraft(list);
  }

  void updateDraftQty(int idx, int delta) {
    final list = [...state.draftLines];
    if (idx < 0 || idx >= list.length) return;
    final nextQty = list[idx].quantity + delta;
    if (nextQty <= 0) {
      list.removeAt(idx);
    } else {
      list[idx] = list[idx].copyWith(quantity: nextQty);
    }
    state = state.copyWith(draftLines: list);
    _persistDraft(list);
  }

  Future<bool> submitOrder(bool saveAsDraft) async {
    if (state.draftLines.isEmpty) return false;
    final auth = ref.read(authProvider);
    final itemsPayload = state.draftLines
        .map(
          (d) => {
            'menuItemId': d.menuItem.id,
            if (d.variantId != null) 'variantId': d.variantId,
            'modifierIds': d.modifierIds,
            'quantity': d.quantity,
            'notes': d.notes,
          },
        )
        .toList();

    final target = state.addToOrderTarget;
    final payload = target != null
        ? {'items': itemsPayload}
        : {
            'branchId': auth.activeBranchId,
            'orderType': 'DINE_IN',
            'tableId': state.selectedTableId.isNotEmpty
                ? state.selectedTableId
                : null,
            'chairNumbers': state.selectedTableId.isNotEmpty
                ? state.selectedChairNumbers
                : <int>[],
            'saveAsDraft': saveAsDraft,
            if (state.selectedChairNumbers.isNotEmpty)
              'paxCount': state.selectedChairNumbers.length,
            'sourceDeviceId': 'waiter-mobile',
            'items': itemsPayload,
          };

    try {
      final res = await _offline.executeOrQueue<Map<String, dynamic>>(
        endpoint: target != null
            ? '/api/v1/orders/${target.id}/items'
            : '/api/v1/orders',
        payload: payload,
        description: target != null
            ? 'Add ${state.draftLines.length} items to ${target.orderNumber}'
            : 'New Dine-In Order',
      );

      state = state.copyWith(
        draftLines: const [],
        selectedChairNumbers: const [],
        clearAddToOrderTarget: true,
      );
      await _persistDraft(const []);

      if (!res.synced) {
        final q = await _offline.loadQueue();
        state = state.copyWith(offlineQueue: q);
        _toastController.add(
          const ToastEvent(
            'Queued offline locally — NOT yet visible to kitchen staff until synced!',
            kind: 'info',
          ),
        );
        return false;
      }

      final orderNum = res.data?['orderNumber']?.toString() ?? '';
      _toastController.add(
        ToastEvent(
          saveAsDraft
              ? 'Saved draft $orderNum'
              : 'Order $orderNum acknowledged & sent to kitchen!',
          kind: 'success',
        ),
      );
      await loadData(silent: true);
      return true;
    } catch (e) {
      _toastController.add(ToastEvent(e.toString(), kind: 'error'));
      return false;
    }
  }

  Future<void> flushOfflineQueue() async {
    final res = await _offline.flushQueue();
    final q = await _offline.loadQueue();
    state = state.copyWith(offlineQueue: q);
    if (res.flushed > 0) {
      _toastController.add(
        ToastEvent('Synced ${res.flushed} queued command(s)', kind: 'success'),
      );
      await loadData(silent: true);
    } else if (res.remaining > 0) {
      _toastController.add(
        const ToastEvent('Still unable to sync queued commands', kind: 'error'),
      );
    }
  }

  Future<void> sendDraftOrder(String orderId) async {
    await _api.post<dynamic>('/api/v1/orders/$orderId/confirm');
    _toastController.add(
      const ToastEvent('Draft sent to kitchen', kind: 'success'),
    );
    await loadData(silent: true);
  }

  Future<void> acceptToKitchen(OrderDto o) async {
    await _api.post<dynamic>('/api/v1/orders/${o.id}/accept-to-kitchen');
    _toastController.add(
      ToastEvent('Order ${o.orderNumber} confirmed — sent to kitchen',
          kind: 'success'),
    );
    await loadData(silent: true);
  }

  Future<void> markServed(String orderId) async {
    await _api.patch<dynamic>('/api/v1/orders/$orderId/status', {
      'status': 'SERVED',
      'reason': 'Served by waiter',
    });
    await loadData(silent: true);
  }

  Future<void> transferTable(String orderId, String targetTableId) async {
    await _api.post<dynamic>('/api/v1/orders/$orderId/transfer-table', {
      'targetTableId': targetTableId,
      'reason': 'Guest moved table',
    });
    _toastController.add(
      const ToastEvent('Table transferred & audited', kind: 'success'),
    );
    await loadData(silent: true);
  }

  Future<void> requestBill(String orderId) async {
    await _api.post<dynamic>('/api/v1/orders/$orderId/bill-requests');
    _toastController.add(
      const ToastEvent('Bill requested from Cashier', kind: 'success'),
    );
    await loadData(silent: true);
  }

  Future<void> requestCancel(String orderId) async {
    await _api.post<dynamic>('/api/v1/orders/$orderId/cancel-requests', {
      'reason': 'Guest changed mind',
    });
    _toastController.add(
      const ToastEvent('Cancel request sent to Manager', kind: 'info'),
    );
  }

  Future<void> ackWaiterCall(WaiterCallDto call) async {
    await _api.post<dynamic>('/api/v1/waiter/calls/${call.id}/ack');
    _toastController.add(
      ToastEvent(
        'Acknowledged ${call.seatLabel ?? call.tableNumber ?? 'table'}',
        kind: 'success',
      ),
    );
    await loadData(silent: true);
  }
}
