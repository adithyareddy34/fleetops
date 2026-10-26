import { eq, and } from 'drizzle-orm';
import { db } from '../../db/client';
import { organizations, users, sessions } from '../../db/schema';
import {
  hashPassword,
  verifyPassword,
  generateSessionToken,
  hashSessionToken,
  generateCsrfToken,
} from '../../common/utils/crypto';
import {
  ConflictError,
  UnauthorizedError,
  NotFoundError,
  BadRequestError,
} from '../../common/errors';
import {
  RegisterOrganizationInput,
  RegisterCustomerInput,
  LoginInput,
  UserProfile,
} from '@fleetops/contracts';

const SESSION_DURATION_DAYS = 7;

export interface SessionResult {
  sessionToken: string;
  csrfToken: string;
  expiresAt: Date;
  user: UserProfile;
}

export class AuthService {
  async registerOrganization(data: RegisterOrganizationInput): Promise<SessionResult> {
    // Check if slug or email exists
    const [existingOrg] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.slug, data.organizationSlug.toLowerCase()));

    if (existingOrg) {
      throw new ConflictError('An organization with this slug already exists.');
    }

    const passwordHash = await hashPassword(data.adminPassword);

    // Run in transaction: create org + create initial admin
    const result = await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(organizations)
        .values({
          name: data.organizationName,
          slug: data.organizationSlug.toLowerCase(),
          currency: data.currency || 'INR',
        })
        .returning();

      if (!org) {
        throw new BadRequestError('Failed to create organization.');
      }

      const [adminUser] = await tx
        .insert(users)
        .values({
          organizationId: org.id,
          email: data.adminEmail.toLowerCase(),
          passwordHash,
          firstName: data.adminFirstName,
          lastName: data.adminLastName,
          role: 'ADMIN',
        })
        .returning();

      if (!adminUser) {
        throw new BadRequestError('Failed to create admin user.');
      }

      return { org, adminUser };
    });

    return this.createSession(result.adminUser.id, result.org.id);
  }

  async registerCustomer(
    organizationId: string,
    data: RegisterCustomerInput
  ): Promise<SessionResult> {
    const [org] = await db
      .select()
      .from(organizations)
      .where(eq(organizations.id, organizationId));

    if (!org) {
      throw new NotFoundError('Organization not found.');
    }

    const [existingUser] = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.organizationId, organizationId),
          eq(users.email, data.email.toLowerCase())
        )
      );

    if (existingUser) {
      throw new ConflictError('A user with this email already exists in this organization.');
    }

    const passwordHash = await hashPassword(data.password);

    const [customer] = await db
      .insert(users)
      .values({
        organizationId,
        email: data.email.toLowerCase(),
        passwordHash,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        role: 'CUSTOMER',
      })
      .returning();

    if (!customer) {
      throw new BadRequestError('Failed to create customer account.');
    }

    return this.createSession(customer.id, organizationId);
  }

  async login(data: LoginInput, orgSlug?: string): Promise<SessionResult> {
    let orgId: string | undefined;

    if (orgSlug) {
      const [org] = await db
        .select()
        .from(organizations)
        .where(eq(organizations.slug, orgSlug.toLowerCase()));

      if (!org) {
        throw new NotFoundError('Organization not found.');
      }
      orgId = org.id;
    }

    const conditions = [eq(users.email, data.email.toLowerCase())];
    if (orgId) {
      conditions.push(eq(users.organizationId, orgId));
    }

    const userList = await db
      .select()
      .from(users)
      .where(and(...conditions));

    if (userList.length === 0) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    // If multiple organizations and no slug provided, take the first or require slug
    const targetUser = userList[0];
    if (!targetUser) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const valid = await verifyPassword(data.password, targetUser.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    return this.createSession(targetUser.id, targetUser.organizationId);
  }

  async logout(sessionId: string): Promise<void> {
    await db.delete(sessions).where(eq(sessions.id, sessionId));
  }

  async getUserProfile(userId: string, organizationId: string): Promise<UserProfile> {
    const [record] = await db
      .select({
        user: users,
        org: organizations,
      })
      .from(users)
      .innerJoin(organizations, eq(users.organizationId, organizations.id))
      .where(and(eq(users.id, userId), eq(users.organizationId, organizationId)));

    if (!record) {
      throw new NotFoundError('User profile not found.');
    }

    return {
      id: record.user.id,
      organizationId: record.org.id,
      organizationName: record.org.name,
      organizationSlug: record.org.slug,
      currency: record.org.currency,
      email: record.user.email,
      firstName: record.user.firstName,
      lastName: record.user.lastName,
      role: record.user.role as any,
      createdAt: record.user.createdAt.toISOString(),
    };
  }

  async createStaff(orgId: string, data: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    phone?: string;
    role?: 'STAFF' | 'ADMIN';
  }) {
    const [existing] = await db
      .select()
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.email, data.email.toLowerCase())));

    if (existing) {
      throw new ConflictError('A user with this email already exists in this organization.');
    }

    const passwordHash = await hashPassword(data.password);
    const [newUser] = await db
      .insert(users)
      .values({
        organizationId: orgId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email.toLowerCase(),
        phone: data.phone,
        passwordHash,
        role: data.role || 'STAFF',
      })
      .returning();

    if (!newUser) {
      throw new BadRequestError('Failed to create staff member.');
    }

    return {
      id: newUser.id,
      organizationId: newUser.organizationId,
      firstName: newUser.firstName,
      lastName: newUser.lastName,
      email: newUser.email,
      phone: newUser.phone,
      role: newUser.role,
      createdAt: newUser.createdAt.toISOString(),
    };
  }

  async changePassword(
    userId: string,
    orgId: string,
    data: { currentPassword: string; newPassword: string }
  ) {
    const [user] = await db
      .select()
      .from(users)
      .where(and(eq(users.id, userId), eq(users.organizationId, orgId)));

    if (!user) {
      throw new NotFoundError('User not found.');
    }

    const valid = await verifyPassword(data.currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestError('Current password does not match.');
    }

    const newHash = await hashPassword(data.newPassword);
    await db
      .update(users)
      .set({
        passwordHash: newHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    return { message: 'Password changed successfully.' };
  }

  async listUsers(
    orgId: string,
    query: { role?: string; search?: string; page?: number; limit?: number }
  ) {
    const conditions = [eq(users.organizationId, orgId)];

    if (query.role) {
      conditions.push(eq(users.role, query.role as any));
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const userRecords = await db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
        phone: users.phone,
        role: users.role,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset);

    return {
      items: userRecords.map((u) => ({
        ...u,
        createdAt: u.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total: userRecords.length,
      },
    };
  }

  private async createSession(userId: string, organizationId: string): Promise<SessionResult> {
    const sessionToken = generateSessionToken();
    const tokenHash = hashSessionToken(sessionToken);
    const csrfToken = generateCsrfToken();

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + SESSION_DURATION_DAYS);

    await db.insert(sessions).values({
      userId,
      organizationId,
      tokenHash,
      expiresAt,
    });

    const userProfile = await this.getUserProfile(userId, organizationId);

    return {
      sessionToken,
      csrfToken,
      expiresAt,
      user: userProfile,
    };
  }
}

export const authService = new AuthService();
