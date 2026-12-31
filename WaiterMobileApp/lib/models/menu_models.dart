class MenuCategoryDto {
  final String id;
  final String tenantId;
  final String? branchId;
  final String name;
  final int sortOrder;
  final bool active;

  const MenuCategoryDto({
    required this.id,
    required this.tenantId,
    this.branchId,
    required this.name,
    required this.sortOrder,
    required this.active,
  });

  factory MenuCategoryDto.fromJson(Map<String, dynamic> json) {
    return MenuCategoryDto(
      id: json['id']?.toString() ?? '',
      tenantId: json['tenantId']?.toString() ?? '',
      branchId: json['branchId']?.toString(),
      name: json['name']?.toString() ?? '',
      sortOrder: (json['sortOrder'] as num?)?.toInt() ?? 0,
      active: json['active'] != false,
    );
  }
}

class MenuVariantDto {
  final String id;
  final String name;
  final int priceDeltaMinor;

  const MenuVariantDto({
    required this.id,
    required this.name,
    required this.priceDeltaMinor,
  });

  factory MenuVariantDto.fromJson(Map<String, dynamic> json) {
    return MenuVariantDto(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      priceDeltaMinor: (json['priceDeltaMinor'] as num?)?.toInt() ?? 0,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'priceDeltaMinor': priceDeltaMinor,
      };
}

class MenuModifierDto {
  final String id;
  final String name;
  final int priceMinor;
  final bool available;

  const MenuModifierDto({
    required this.id,
    required this.name,
    required this.priceMinor,
    required this.available,
  });

  factory MenuModifierDto.fromJson(Map<String, dynamic> json) {
    return MenuModifierDto(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      priceMinor: (json['priceMinor'] as num?)?.toInt() ?? 0,
      available: json['available'] != false,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'priceMinor': priceMinor,
        'available': available,
      };
}

class MenuAddonOptionDto {
  final String id;
  final String name;
  final int priceMinor;
  final Map<String, int>? variantPricesMinor;
  final bool available;

  const MenuAddonOptionDto({
    required this.id,
    required this.name,
    required this.priceMinor,
    this.variantPricesMinor,
    required this.available,
  });

  factory MenuAddonOptionDto.fromJson(Map<String, dynamic> json) {
    final rawVar = json['variantPricesMinor'];
    Map<String, int>? varMap;
    if (rawVar is Map) {
      varMap = rawVar.map(
        (k, v) => MapEntry(k.toString(), (v as num?)?.toInt() ?? 0),
      );
    }
    return MenuAddonOptionDto(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      priceMinor: (json['priceMinor'] as num?)?.toInt() ?? 0,
      variantPricesMinor: varMap,
      available: json['available'] != false,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'priceMinor': priceMinor,
        if (variantPricesMinor != null) 'variantPricesMinor': variantPricesMinor,
        'available': available,
      };
}

class MenuAddonGroupDto {
  final String id;
  final String name;
  final int minSelect;
  final int maxSelect;
  final List<MenuAddonOptionDto> options;

  const MenuAddonGroupDto({
    required this.id,
    required this.name,
    required this.minSelect,
    required this.maxSelect,
    required this.options,
  });

  factory MenuAddonGroupDto.fromJson(Map<String, dynamic> json) {
    return MenuAddonGroupDto(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      minSelect: (json['minSelect'] as num?)?.toInt() ?? 0,
      maxSelect: (json['maxSelect'] as num?)?.toInt() ?? 0,
      options: (json['options'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(MenuAddonOptionDto.fromJson)
          .toList(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'minSelect': minSelect,
        'maxSelect': maxSelect,
        'options': options.map((o) => o.toJson()).toList(),
      };
}

class MenuItemDto {
  final String id;
  final String tenantId;
  final String? branchId;
  final String categoryId;
  final String? categoryName;
  final String name;
  final String description;
  final int basePriceMinor;
  final String currency;
  final int taxRateBps;
  final String station;
  final bool vegetarian;
  final String? dietaryType;
  final String? shortCode;
  final bool favorite;
  final bool available;
  final int prepTimeMinutes;
  final List<MenuVariantDto> variants;
  final List<MenuModifierDto> modifiers;
  final List<MenuAddonGroupDto> addonGroups;
  final String? imageUrl;

  const MenuItemDto({
    required this.id,
    required this.tenantId,
    this.branchId,
    required this.categoryId,
    this.categoryName,
    required this.name,
    required this.description,
    required this.basePriceMinor,
    required this.currency,
    required this.taxRateBps,
    required this.station,
    required this.vegetarian,
    this.dietaryType,
    this.shortCode,
    required this.favorite,
    required this.available,
    required this.prepTimeMinutes,
    required this.variants,
    required this.modifiers,
    required this.addonGroups,
    this.imageUrl,
  });

  String get effectiveDiet => dietaryType ?? (vegetarian ? 'VEG' : 'NON_VEG');

  bool get hasCustomizations =>
      variants.isNotEmpty || addonGroups.isNotEmpty || modifiers.isNotEmpty;

  factory MenuItemDto.fromJson(Map<String, dynamic> json) {
    return MenuItemDto(
      id: json['id']?.toString() ?? '',
      tenantId: json['tenantId']?.toString() ?? '',
      branchId: json['branchId']?.toString(),
      categoryId: json['categoryId']?.toString() ?? '',
      categoryName: json['categoryName']?.toString(),
      name: json['name']?.toString() ?? '',
      description: json['description']?.toString() ?? '',
      basePriceMinor: (json['basePriceMinor'] as num?)?.toInt() ?? 0,
      currency: json['currency']?.toString() ?? 'INR',
      taxRateBps: (json['taxRateBps'] as num?)?.toInt() ?? 0,
      station: json['station']?.toString() ?? 'MAIN',
      vegetarian: json['vegetarian'] == true,
      dietaryType: json['dietaryType']?.toString(),
      shortCode: json['shortCode']?.toString(),
      favorite: json['favorite'] == true,
      available: json['available'] != false,
      prepTimeMinutes: (json['prepTimeMinutes'] as num?)?.toInt() ?? 10,
      variants: (json['variants'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(MenuVariantDto.fromJson)
          .toList(),
      modifiers: (json['modifiers'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(MenuModifierDto.fromJson)
          .toList(),
      addonGroups: (json['addonGroups'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(MenuAddonGroupDto.fromJson)
          .toList(),
      imageUrl: json['imageUrl']?.toString(),
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'tenantId': tenantId,
        if (branchId != null) 'branchId': branchId,
        'categoryId': categoryId,
        if (categoryName != null) 'categoryName': categoryName,
        'name': name,
        'description': description,
        'basePriceMinor': basePriceMinor,
        'currency': currency,
        'taxRateBps': taxRateBps,
        'station': station,
        'vegetarian': vegetarian,
        if (dietaryType != null) 'dietaryType': dietaryType,
        if (shortCode != null) 'shortCode': shortCode,
        'favorite': favorite,
        'available': available,
        'prepTimeMinutes': prepTimeMinutes,
        'variants': variants.map((v) => v.toJson()).toList(),
        'modifiers': modifiers.map((m) => m.toJson()).toList(),
        'addonGroups': addonGroups.map((g) => g.toJson()).toList(),
        if (imageUrl != null) 'imageUrl': imageUrl,
      };
}
