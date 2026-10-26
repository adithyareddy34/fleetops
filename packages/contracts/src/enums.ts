export const USER_ROLES = ['ADMIN', 'STAFF', 'CUSTOMER'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const EQUIPMENT_STATUSES = ['AVAILABLE', 'RENTED', 'MAINTENANCE', 'ARCHIVED'] as const;
export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export const BOOKING_STATUSES = [
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'ACTIVE',
  'RETURNED',
  'COMPLETED',
  'CANCELLED',
  'OVERDUE',
  'DISPUTED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const MAINTENANCE_STATUSES = ['SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'] as const;
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ALLOCATION_TYPES = ['BOOKING', 'MAINTENANCE'] as const;
export type AllocationType = (typeof ALLOCATION_TYPES)[number];
