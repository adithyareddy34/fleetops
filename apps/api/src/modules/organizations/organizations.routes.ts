import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { organizations } from '../../db/schema';
import { authenticate } from '../../common/guards/auth';
import { NotFoundError } from '../../common/errors';
import { z } from 'zod';

export async function organizationsRoutes(app: FastifyInstance) {
  // Public Organization Lookup by Slug (Used for frontend routing)
  app.get(
    '/by-slug/:slug',
    async (request: FastifyRequest, reply: FastifyReply) => {
      const paramsSchema = z.object({
        slug: z.string().min(1).max(100),
      });
      const { slug } = paramsSchema.parse(request.params);

      const [org] = await db
        .select({
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          currency: organizations.currency,
          createdAt: organizations.createdAt,
        })
        .from(organizations)
        .where(eq(organizations.slug, slug.toLowerCase()));

      if (!org) {
        throw new NotFoundError(`Organization with slug '${slug}' was not found.`);
      }

      return reply.send({
        success: true,
        data: {
          ...org,
          createdAt: org.createdAt.toISOString(),
        },
      });
    }
  );

  // Get Current Authenticated Organization Profile
  app.get(
    '/current',
    { preHandler: [authenticate] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const [org] = await db
        .select({
          id: organizations.id,
          name: organizations.name,
          slug: organizations.slug,
          currency: organizations.currency,
          createdAt: organizations.createdAt,
        })
        .from(organizations)
        .where(eq(organizations.id, request.organization.id));

      if (!org) {
        throw new NotFoundError('Organization not found.');
      }

      return reply.send({
        success: true,
        data: {
          ...org,
          createdAt: org.createdAt.toISOString(),
        },
      });
    }
  );
}
