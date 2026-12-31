class ReservationSummaryDto {
  final String id;
  final String customerName;
  final String? customerPhone;
  final int? guestCount;
  final String slotLabel;

  const ReservationSummaryDto({
    required this.id,
    required this.customerName,
    this.customerPhone,
    this.guestCount,
    required this.slotLabel,
  });

  factory ReservationSummaryDto.fromJson(Map<String, dynamic> json) {
    return ReservationSummaryDto(
      id: json['id']?.toString() ?? '',
      customerName: json['customerName']?.toString() ?? '',
      customerPhone: json['customerPhone']?.toString(),
      guestCount: (json['guestCount'] as num?)?.toInt(),
      slotLabel: json['slotLabel']?.toString() ?? '',
    );
  }
}

class DiningTableDto {
  final String id;
  final String tenantId;
  final String branchId;
  final String sectionId;
  final String sectionName;
  final String tableNumber;
  final int capacity;
  final String status;
  final String? assignedWaiterId;
  final String? assignedWaiterName;
  final String? activeOrderId;
  final int? guestCount;
  final String? reservationName;
  final String? reservationTime;
  final List<ReservationSummaryDto> upcomingReservations;

  const DiningTableDto({
    required this.id,
    required this.tenantId,
    required this.branchId,
    required this.sectionId,
    required this.sectionName,
    required this.tableNumber,
    required this.capacity,
    required this.status,
    this.assignedWaiterId,
    this.assignedWaiterName,
    this.activeOrderId,
    this.guestCount,
    this.reservationName,
    this.reservationTime,
    required this.upcomingReservations,
  });

  factory DiningTableDto.fromJson(Map<String, dynamic> json) {
    return DiningTableDto(
      id: json['id']?.toString() ?? '',
      tenantId: json['tenantId']?.toString() ?? '',
      branchId: json['branchId']?.toString() ?? '',
      sectionId: json['sectionId']?.toString() ?? '',
      sectionName: json['sectionName']?.toString() ?? 'Dining Area',
      tableNumber: json['tableNumber']?.toString() ?? '',
      capacity: (json['capacity'] as num?)?.toInt() ?? 1,
      status: json['status']?.toString() ?? 'AVAILABLE',
      assignedWaiterId: json['assignedWaiterId']?.toString(),
      assignedWaiterName: json['assignedWaiterName']?.toString(),
      activeOrderId: json['activeOrderId']?.toString(),
      guestCount: (json['guestCount'] as num?)?.toInt(),
      reservationName: json['reservationName']?.toString(),
      reservationTime: json['reservationTime']?.toString(),
      upcomingReservations:
          (json['upcomingReservations'] as List<dynamic>? ?? [])
              .whereType<Map<String, dynamic>>()
              .map(ReservationSummaryDto.fromJson)
              .toList(),
    );
  }
}
