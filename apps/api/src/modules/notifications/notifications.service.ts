import { eq, and, desc } from 'drizzle-orm';
import { db } from '../../db/client';
import { notifications } from '../../db/schema';
import { NotFoundError } from '../../common/errors';

export class NotificationsService {
  async createNotification(params: {
    organizationId: string;
    userId: string;
    title: string;
    message: string;
    type?: string;
  }) {
    const [record] = await db
      .insert(notifications)
      .values({
        organizationId: params.organizationId,
        userId: params.userId,
        title: params.title,
        message: params.message,
        type: params.type || 'INFO',
        isRead: false,
      })
      .returning();

    return record;
  }

  async listUserNotifications(orgId: string, userId: string) {
    return db
      .select()
      .from(notifications)
      .where(and(eq(notifications.organizationId, orgId), eq(notifications.userId, userId)))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
  }

  async markAsRead(orgId: string, userId: string, notificationId: string) {
    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(
        and(
          eq(notifications.id, notificationId),
          eq(notifications.organizationId, orgId),
          eq(notifications.userId, userId)
        )
      )
      .returning();

    if (!updated) {
      throw new NotFoundError('Notification not found.');
    }

    return updated;
  }
}

export const notificationsService = new NotificationsService();
