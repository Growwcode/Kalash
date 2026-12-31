import 'package:flutter_test/flutter_test.dart';
import 'package:waiter_mobile_app/core/utils/formatters.dart';
import 'package:waiter_mobile_app/models/order_models.dart';

void main() {
  test('formatMoneyMinor formats INR currency properly', () {
    expect(formatMoneyMinor(12500, 'INR'), contains('125.00'));
    expect(formatMoneyMinor(0, 'INR'), contains('0.00'));
  });

  test('OrderDto parses backend JSON payload cleanly', () {
    final order = OrderDto.fromJson({
      'id': 'ord-1',
      'tenantId': 't-1',
      'branchId': 'b-1',
      'orderNumber': 'ORD-101',
      'orderType': 'DINE_IN',
      'tableId': 'tbl-1',
      'tableNumber': '1',
      'chairNumbers': [1, 2],
      'status': 'IN_KITCHEN',
      'items': [
        {
          'lineId': 'l-1',
          'menuItemId': 'm-1',
          'nameSnapshot': 'Paneer Tikka',
          'quantity': 2,
          'unitPriceMinor': 25000,
          'modifierTotalMinor': 0,
          'station': 'TANDOOR',
          'kitchenStatus': 'PENDING',
        }
      ],
      'totals': {
        'subtotalMinor': 50000,
        'discountMinor': 0,
        'serviceChargeMinor': 0,
        'taxMinor': 2500,
        'totalMinor': 52500,
        'currency': 'INR',
      },
      'kotCount': 1,
      'createdAt': '2026-12-31T10:00:00Z',
      'updatedAt': '2026-12-31T10:00:00Z',
    });

    expect(order.orderNumber, 'ORD-101');
    expect(order.chairNumbers, [1, 2]);
    expect(order.items.length, 1);
    expect(order.totals.totalMinor, 52500);
  });
}
