class MembershipDto {
  final String id;
  final String userId;
  final String? tenantId;
  final String? tenantName;
  final List<String> branchIds;
  final String? defaultBranchId;
  final String role;
  final List<String> permissions;
  final num? maxDiscountPercent;
  final int? maxRefundMinor;
  final String status;

  const MembershipDto({
    required this.id,
    required this.userId,
    this.tenantId,
    this.tenantName,
    required this.branchIds,
    this.defaultBranchId,
    required this.role,
    required this.permissions,
    this.maxDiscountPercent,
    this.maxRefundMinor,
    required this.status,
  });

  factory MembershipDto.fromJson(Map<String, dynamic> json) {
    return MembershipDto(
      id: json['id']?.toString() ?? '',
      userId: json['userId']?.toString() ?? '',
      tenantId: json['tenantId']?.toString(),
      tenantName: json['tenantName']?.toString(),
      branchIds: (json['branchIds'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      defaultBranchId: json['defaultBranchId']?.toString(),
      role: json['role']?.toString() ?? '',
      permissions: (json['permissions'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      maxDiscountPercent: json['maxDiscountPercent'] as num?,
      maxRefundMinor: (json['maxRefundMinor'] as num?)?.toInt(),
      status: json['status']?.toString() ?? 'ACTIVE',
    );
  }
}

class UserProfileDto {
  final String id;
  final String email;
  final String fullName;
  final String? phone;
  final bool platformUser;
  final bool mfaEnabled;
  final String? activeTenantId;
  final String? activeBranchId;
  final String activeRole;
  final List<String> permissions;
  final List<MembershipDto> memberships;

  const UserProfileDto({
    required this.id,
    required this.email,
    required this.fullName,
    this.phone,
    required this.platformUser,
    required this.mfaEnabled,
    this.activeTenantId,
    this.activeBranchId,
    required this.activeRole,
    required this.permissions,
    required this.memberships,
  });

  factory UserProfileDto.fromJson(Map<String, dynamic> json) {
    return UserProfileDto(
      id: json['id']?.toString() ?? '',
      email: json['email']?.toString() ?? '',
      fullName: json['fullName']?.toString() ?? '',
      phone: json['phone']?.toString(),
      platformUser: json['platformUser'] == true,
      mfaEnabled: json['mfaEnabled'] == true,
      activeTenantId: json['activeTenantId']?.toString(),
      activeBranchId: json['activeBranchId']?.toString(),
      activeRole: json['activeRole']?.toString() ?? '',
      permissions: (json['permissions'] as List<dynamic>? ?? [])
          .map((e) => e.toString())
          .toList(),
      memberships: (json['memberships'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(MembershipDto.fromJson)
          .toList(),
    );
  }
}

class AuthTokensDto {
  final String accessToken;
  final String refreshToken;
  final String tokenType;
  final int expiresInSeconds;
  final bool mfaRequired;
  final UserProfileDto user;

  const AuthTokensDto({
    required this.accessToken,
    required this.refreshToken,
    required this.tokenType,
    required this.expiresInSeconds,
    required this.mfaRequired,
    required this.user,
  });

  factory AuthTokensDto.fromJson(Map<String, dynamic> json) {
    return AuthTokensDto(
      accessToken: json['accessToken']?.toString() ?? '',
      refreshToken: json['refreshToken']?.toString() ?? '',
      tokenType: json['tokenType']?.toString() ?? 'Bearer',
      expiresInSeconds: (json['expiresInSeconds'] as num?)?.toInt() ?? 0,
      mfaRequired: json['mfaRequired'] == true,
      user: UserProfileDto.fromJson(
        (json['user'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }
}

class BranchDto {
  final String id;
  final String tenantId;
  final String code;
  final String name;
  final String address;
  final String phone;
  final String timezone;
  final String businessHours;
  final int taxRateBps;
  final int serviceChargeBps;
  final String status;

  const BranchDto({
    required this.id,
    required this.tenantId,
    required this.code,
    required this.name,
    required this.address,
    required this.phone,
    required this.timezone,
    required this.businessHours,
    required this.taxRateBps,
    required this.serviceChargeBps,
    required this.status,
  });

  factory BranchDto.fromJson(Map<String, dynamic> json) {
    return BranchDto(
      id: json['id']?.toString() ?? '',
      tenantId: json['tenantId']?.toString() ?? '',
      code: json['code']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      address: json['address']?.toString() ?? '',
      phone: json['phone']?.toString() ?? '',
      timezone: json['timezone']?.toString() ?? '',
      businessHours: json['businessHours']?.toString() ?? '',
      taxRateBps: (json['taxRateBps'] as num?)?.toInt() ?? 0,
      serviceChargeBps: (json['serviceChargeBps'] as num?)?.toInt() ?? 0,
      status: json['status']?.toString() ?? 'OPEN',
    );
  }
}
