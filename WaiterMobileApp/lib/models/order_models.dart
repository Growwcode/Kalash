import 'menu_models.dart';

class OrderItemSnapshotDto {
  final String lineId;
  final String menuItemId;
  final String nameSnapshot;
  final String? variantName;
  final int quantity;
  final int unitPriceMinor;
  final int modifierTotalMinor;
  final String station;
  final String? notes;
  final String kitchenStatus;

  const OrderItemSnapshotDto({
    required this.lineId,
    required this.menuItemId,
    required this.nameSnapshot,
    this.variantName,
    required this.quantity,
    required this.unitPriceMinor,
    required this.modifierTotalMinor,
    required this.station,
    this.notes,
    required this.kitchenStatus,
  });

  factory OrderItemSnapshotDto.fromJson(Map<String, dynamic> json) {
    return OrderItemSnapshotDto(
      lineId: json['lineId']?.toString() ?? '',
      menuItemId: json['menuItemId']?.toString() ?? '',
      nameSnapshot: json['nameSnapshot']?.toString() ?? '',
      variantName: json['variantName']?.toString(),
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      unitPriceMinor: (json['unitPriceMinor'] as num?)?.toInt() ?? 0,
      modifierTotalMinor: (json['modifierTotalMinor'] as num?)?.toInt() ?? 0,
      station: json['station']?.toString() ?? 'MAIN',
      notes: json['notes']?.toString(),
      kitchenStatus: json['kitchenStatus']?.toString() ?? 'PENDING',
    );
  }
}

class OrderTotalsDto {
  final int subtotalMinor;
  final int discountMinor;
  final int serviceChargeMinor;
  final int taxMinor;
  final int totalMinor;
  final String currency;

  const OrderTotalsDto({
    required this.subtotalMinor,
    required this.discountMinor,
    required this.serviceChargeMinor,
    required this.taxMinor,
    required this.totalMinor,
    required this.currency,
  });

  factory OrderTotalsDto.fromJson(Map<String, dynamic> json) {
    return OrderTotalsDto(
      subtotalMinor: (json['subtotalMinor'] as num?)?.toInt() ?? 0,
      discountMinor: (json['discountMinor'] as num?)?.toInt() ?? 0,
      serviceChargeMinor: (json['serviceChargeMinor'] as num?)?.toInt() ?? 0,
      taxMinor: (json['taxMinor'] as num?)?.toInt() ?? 0,
      totalMinor: (json['totalMinor'] as num?)?.toInt() ?? 0,
      currency: json['currency']?.toString() ?? 'INR',
    );
  }
}

class OrderDto {
  final String id;
  final String tenantId;
  final String branchId;
  final String orderNumber;
  final String orderType;
  final String? tableId;
  final String? tableNumber;
  final List<int> chairNumbers;
  final String? customerName;
  final String status;
  final List<OrderItemSnapshotDto> items;
  final OrderTotalsDto totals;
  final int kotCount;
  final String createdAt;
  final String updatedAt;

  const OrderDto({
    required this.id,
    required this.tenantId,
    required this.branchId,
    required this.orderNumber,
    required this.orderType,
    this.tableId,
    this.tableNumber,
    required this.chairNumbers,
    this.customerName,
    required this.status,
    required this.items,
    required this.totals,
    required this.kotCount,
    required this.createdAt,
    required this.updatedAt,
  });

  factory OrderDto.fromJson(Map<String, dynamic> json) {
    return OrderDto(
      id: json['id']?.toString() ?? '',
      tenantId: json['tenantId']?.toString() ?? '',
      branchId: json['branchId']?.toString() ?? '',
      orderNumber: json['orderNumber']?.toString() ?? '',
      orderType: json['orderType']?.toString() ?? 'DINE_IN',
      tableId: json['tableId']?.toString(),
      tableNumber: json['tableNumber']?.toString(),
      chairNumbers: (json['chairNumbers'] as List<dynamic>? ?? [])
          .map((e) => (e as num).toInt())
          .toList(),
      customerName: json['customerName']?.toString(),
      status: json['status']?.toString() ?? 'DRAFT',
      items: (json['items'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(OrderItemSnapshotDto.fromJson)
          .toList(),
      totals: OrderTotalsDto.fromJson(
        (json['totals'] as Map<String, dynamic>?) ?? const {},
      ),
      kotCount: (json['kotCount'] as num?)?.toInt() ?? 0,
      createdAt: json['createdAt']?.toString() ?? '',
      updatedAt: json['updatedAt']?.toString() ?? '',
    );
  }
}

class WaiterCallDto {
  final String id;
  final String tenantId;
  final String branchId;
  final String? tableId;
  final String? tableNumber;
  final String? seatLabel;
  final String? customerName;
  final String? reason;
  final String? note;
  final String status;
  final String createdAt;

  const WaiterCallDto({
    required this.id,
    required this.tenantId,
    required this.branchId,
    this.tableId,
    this.tableNumber,
    this.seatLabel,
    this.customerName,
    this.reason,
    this.note,
    required this.status,
    required this.createdAt,
  });

  factory WaiterCallDto.fromJson(Map<String, dynamic> json) {
    return WaiterCallDto(
      id: json['id']?.toString() ?? '',
      tenantId: json['tenantId']?.toString() ?? '',
      branchId: json['branchId']?.toString() ?? '',
      tableId: json['tableId']?.toString(),
      tableNumber: json['tableNumber']?.toString(),
      seatLabel: json['seatLabel']?.toString(),
      customerName: json['customerName']?.toString(),
      reason: json['reason']?.toString(),
      note: json['note']?.toString(),
      status: json['status']?.toString() ?? 'OPEN',
      createdAt: json['createdAt']?.toString() ?? '',
    );
  }
}

class WaiterDraftLine {
  final String id;
  final MenuItemDto menuItem;
  final String? variantId;
  final String? variantName;
  final List<String> modifierIds;
  final List<String> addonNames;
  final int unitPriceMinor;
  final int quantity;
  final String notes;

  const WaiterDraftLine({
    required this.id,
    required this.menuItem,
    this.variantId,
    this.variantName,
    required this.modifierIds,
    required this.addonNames,
    required this.unitPriceMinor,
    required this.quantity,
    required this.notes,
  });

  WaiterDraftLine copyWith({int? quantity}) => WaiterDraftLine(
        id: id,
        menuItem: menuItem,
        variantId: variantId,
        variantName: variantName,
        modifierIds: modifierIds,
        addonNames: addonNames,
        unitPriceMinor: unitPriceMinor,
        quantity: quantity ?? this.quantity,
        notes: notes,
      );

  factory WaiterDraftLine.fromJson(Map<String, dynamic> json) {
    return WaiterDraftLine(
      id: json['id']?.toString() ?? '',
      menuItem: MenuItemDto.fromJson(
        (json['menuItem'] as Map<String, dynamic>?) ?? const {},
      ),
      variantId: json['variantId']?.toString(),
      variantName: json['variantName']?.toString(),
      modifierIds: (json['modifierIds'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      addonNames: (json['addonNames'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      unitPriceMinor: (json['unitPriceMinor'] as num?)?.toInt() ?? 0,
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      notes: json['notes']?.toString() ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'menuItem': menuItem.toJson(),
        if (variantId != null) 'variantId': variantId,
        if (variantName != null) 'variantName': variantName,
        'modifierIds': modifierIds,
        'addonNames': addonNames,
        'unitPriceMinor': unitPriceMinor,
        'quantity': quantity,
        'notes': notes,
      };
}

class OfflineQueuedCommand {
  final String commandId;
  final String idempotencyKey;
  final String endpoint;
  final String method;
  final Map<String, dynamic>? payload;
  final String description;
  final String createdAtDevice;
  final int attempts;
  final String status;
  final String? lastError;

  const OfflineQueuedCommand({
    required this.commandId,
    required this.idempotencyKey,
    required this.endpoint,
    required this.method,
    this.payload,
    required this.description,
    required this.createdAtDevice,
    required this.attempts,
    required this.status,
    this.lastError,
  });

  OfflineQueuedCommand copyWith({
    int? attempts,
    String? status,
    String? lastError,
  }) =>
      OfflineQueuedCommand(
        commandId: commandId,
        idempotencyKey: idempotencyKey,
        endpoint: endpoint,
        method: method,
        payload: payload,
        description: description,
        createdAtDevice: createdAtDevice,
        attempts: attempts ?? this.attempts,
        status: status ?? this.status,
        lastError: lastError ?? this.lastError,
      );

  factory OfflineQueuedCommand.fromJson(Map<String, dynamic> json) {
    return OfflineQueuedCommand(
      commandId: json['commandId']?.toString() ?? '',
      idempotencyKey: json['idempotencyKey']?.toString() ?? '',
      endpoint: json['endpoint']?.toString() ?? '',
      method: json['method']?.toString() ?? 'POST',
      payload: json['payload'] as Map<String, dynamic>?,
      description: json['description']?.toString() ?? '',
      createdAtDevice: json['createdAtDevice']?.toString() ?? '',
      attempts: (json['attempts'] as num?)?.toInt() ?? 1,
      status: json['status']?.toString() ?? 'QUEUED',
      lastError: json['lastError']?.toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'commandId': commandId,
        'idempotencyKey': idempotencyKey,
        'endpoint': endpoint,
        'method': method,
        if (payload != null) 'payload': payload,
        'description': description,
        'createdAtDevice': createdAtDevice,
        'attempts': attempts,
        'status': status,
        if (lastError != null) 'lastError': lastError,
      };
}

class NotificationFeedItem {
  final String id;
  final String text;
  final String time;
  final String kind;

  const NotificationFeedItem({
    required this.id,
    required this.text,
    required this.time,
    required this.kind,
  });
}
