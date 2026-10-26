import { eq, and, ilike, or, count } from 'drizzle-orm';
import { db } from '../../db/client';
import { equipment, equipmentCategories } from '../../db/schema';
import {
  CreateEquipmentInput,
  UpdateEquipmentInput,
  QueryEquipmentInput,
  CreateCategoryInput,
} from '@fleetops/contracts';
import { NotFoundError, ConflictError } from '../../common/errors';

export class EquipmentService {
  // Categories
  async createCategory(orgId: string, data: CreateCategoryInput) {
    const [existing] = await db
      .select()
      .from(equipmentCategories)
      .where(
        and(
          eq(equipmentCategories.organizationId, orgId),
          eq(equipmentCategories.name, data.name)
        )
      );

    if (existing) {
      throw new ConflictError('A category with this name already exists.');
    }

    const [category] = await db
      .insert(equipmentCategories)
      .values({
        organizationId: orgId,
        name: data.name,
        description: data.description,
      })
      .returning();

    return category;
  }

  async listCategories(orgId: string) {
    return db
      .select()
      .from(equipmentCategories)
      .where(eq(equipmentCategories.organizationId, orgId))
      .orderBy(equipmentCategories.name);
  }

  // Equipment Inventory
  async createEquipment(orgId: string, data: CreateEquipmentInput) {
    // Check asset tag uniqueness within organization
    const [existing] = await db
      .select()
      .from(equipment)
      .where(
        and(
          eq(equipment.organizationId, orgId),
          eq(equipment.assetTag, data.assetTag.toUpperCase())
        )
      );

    if (existing) {
      throw new ConflictError(
        `Equipment with asset tag '${data.assetTag.toUpperCase()}' already exists in your organization.`
      );
    }

    const [item] = await db
      .insert(equipment)
      .values({
        organizationId: orgId,
        categoryId: data.categoryId,
        assetTag: data.assetTag.toUpperCase(),
        name: data.name,
        manufacturer: data.manufacturer,
        model: data.model,
        year: data.year,
        serialNumber: data.serialNumber,
        hourlyRatePaise: data.hourlyRatePaise,
        dailyRatePaise: data.dailyRatePaise,
        currentMeterHours: data.currentMeterHours.toString(),
        location: data.location,
        condition: data.condition || 'GOOD',
        specifications: data.specifications,
        imageUrl: data.imageUrl,
        status: 'AVAILABLE',
      })
      .returning();

    return item;
  }

  async listEquipment(orgId: string, query: QueryEquipmentInput) {
    const conditions = [eq(equipment.organizationId, orgId)];

    if (query.categoryId) {
      conditions.push(eq(equipment.categoryId, query.categoryId));
    }

    if (query.status) {
      conditions.push(eq(equipment.status, query.status));
    }

    if (query.search) {
      const searchPattern = `%${query.search}%`;
      conditions.push(
        or(
          ilike(equipment.name, searchPattern),
          ilike(equipment.manufacturer, searchPattern),
          ilike(equipment.model, searchPattern),
          ilike(equipment.assetTag, searchPattern)
        )!
      );
    }

    const page = query.page || 1;
    const limit = query.limit || 20;
    const offset = (page - 1) * limit;

    const [totalRecord] = await db
      .select({ total: count() })
      .from(equipment)
      .where(and(...conditions));

    const total = totalRecord?.total ?? 0;

    const items = await db
      .select()
      .from(equipment)
      .where(and(...conditions))
      .limit(limit)
      .offset(offset)
      .orderBy(equipment.name);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getEquipmentById(orgId: string, id: string) {
    const [item] = await db
      .select()
      .from(equipment)
      .where(and(eq(equipment.id, id), eq(equipment.organizationId, orgId)));

    if (!item) {
      throw new NotFoundError('Equipment not found.');
    }

    return item;
  }

  async updateEquipment(orgId: string, id: string, data: UpdateEquipmentInput) {
    // Verify item exists and belongs to tenant
    await this.getEquipmentById(orgId, id);

    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (data.name !== undefined) updatePayload['name'] = data.name;
    if (data.categoryId !== undefined) updatePayload['categoryId'] = data.categoryId;
    if (data.manufacturer !== undefined) updatePayload['manufacturer'] = data.manufacturer;
    if (data.model !== undefined) updatePayload['model'] = data.model;
    if (data.year !== undefined) updatePayload['year'] = data.year;
    if (data.serialNumber !== undefined) updatePayload['serialNumber'] = data.serialNumber;
    if (data.hourlyRatePaise !== undefined) updatePayload['hourlyRatePaise'] = data.hourlyRatePaise;
    if (data.dailyRatePaise !== undefined) updatePayload['dailyRatePaise'] = data.dailyRatePaise;
    if (data.currentMeterHours !== undefined) updatePayload['currentMeterHours'] = data.currentMeterHours.toString();
    if (data.location !== undefined) updatePayload['location'] = data.location;
    if (data.condition !== undefined) updatePayload['condition'] = data.condition;
    if (data.status !== undefined) updatePayload['status'] = data.status;
    if (data.specifications !== undefined) updatePayload['specifications'] = data.specifications;
    if (data.imageUrl !== undefined) updatePayload['imageUrl'] = data.imageUrl;

    const [updated] = await db
      .update(equipment)
      .set(updatePayload)
      .where(and(eq(equipment.id, id), eq(equipment.organizationId, orgId)))
      .returning();

    return updated;
  }

  async archiveEquipment(orgId: string, id: string) {
    await this.getEquipmentById(orgId, id);

    const [archived] = await db
      .update(equipment)
      .set({
        status: 'ARCHIVED',
        updatedAt: new Date(),
      })
      .where(and(eq(equipment.id, id), eq(equipment.organizationId, orgId)))
      .returning();

    return archived;
  }
}

export const equipmentService = new EquipmentService();
