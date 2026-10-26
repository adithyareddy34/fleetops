import { z } from 'zod';
import { USER_ROLES } from './enums.js';

export const registerOrganizationSchema = z.object({
  organizationName: z.string().min(2, 'Organization name must be at least 2 characters').max(100),
  organizationSlug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, 'Slug must only contain lowercase letters, numbers, and hyphens'),
  currency: z.string().default('INR'),
  adminFirstName: z.string().min(1, 'First name is required').max(50),
  adminLastName: z.string().min(1, 'Last name is required').max(50),
  adminEmail: z.string().email('Invalid email address'),
  adminPassword: z.string().min(8, 'Password must be at least 8 characters').max(100),
});
export type RegisterOrganizationInput = z.infer<typeof registerOrganizationSchema>;

export const registerCustomerSchema = z.object({
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  phone: z.string().optional(),
});
export type RegisterCustomerInput = z.infer<typeof registerCustomerSchema>;

export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const userProfileSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  organizationName: z.string(),
  organizationSlug: z.string(),
  currency: z.string(),
  email: z.string().email(),
  firstName: z.string(),
  lastName: z.string(),
  role: z.enum(USER_ROLES),
  createdAt: z.string(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

export const createStaffSchema = z.object({
  firstName: z.string().min(1).max(50),
  lastName: z.string().min(1).max(50),
  email: z.string().email('Invalid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters').max(100),
  phone: z.string().optional(),
  role: z.enum(['STAFF', 'ADMIN']).default('STAFF'),
});
export type CreateStaffInput = z.infer<typeof createStaffSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'New password must be at least 8 characters').max(100),
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const queryUsersSchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  search: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type QueryUsersInput = z.infer<typeof queryUsersSchema>;

