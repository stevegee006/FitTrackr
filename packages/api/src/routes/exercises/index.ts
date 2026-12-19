import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createExerciseSchema, updateExerciseSchema } from '@fittrackr/shared';
import * as exerciseService from '../../services/exercise.service.js';
import { searchWger } from '../../services/wger.service.js';
import { mergeExercise } from '../../services/exercise-merge.service.js';

export default async function exerciseRoutes(fastify: FastifyInstance) {
  // GET /exercises — search + paginate
  fastify.get('/exercises', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { search, muscle, equipment, page = '1', limit = '20' } = req.query as any;
      return exerciseService.getExercises(fastify, {
        search,
        muscle,
        equipment,
        page: parseInt(page),
        limit: Math.min(parseInt(limit), 100),
      });
    },
  });

  // GET /exercises/search/wger — proxy Wger search
  fastify.get('/exercises/search/wger', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { q } = req.query as any;
      if (!q || q.length < 2) return { data: [] };
      const results = await searchWger(fastify, q);
      return { data: results };
    },
  });

  // GET /exercises/recent?workoutType=PUSH — what the Add Exercise sheet shows
  // before you type: exercises you did lately, and the ones you use most in
  // this kind of workout. Only performed work counts (checked, non-warmup
  // sets), so a planned-but-skipped exercise is not "recent" (handoff #74).
  fastify.get('/exercises/recent', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { workoutType } = req.query as { workoutType?: string };
      const sets = await fastify.prisma.workoutSet.findMany({
        where: { isCompleted: true, isWarmup: false, workout: { userId: req.user.sub } },
        select: { exerciseId: true, workout: { select: { workoutType: true, logDate: true } } },
        orderBy: [{ workout: { logDate: 'desc' } }],
        take: 1500,
      });
      const recentIds: string[] = [];
      const typeCounts = new Map<string, number>();
      for (const s of sets) {
        if (recentIds.length < 8 && !recentIds.includes(s.exerciseId)) recentIds.push(s.exerciseId);
        if (workoutType && s.workout.workoutType === workoutType) {
          typeCounts.set(s.exerciseId, (typeCounts.get(s.exerciseId) ?? 0) + 1);
        }
      }
      const suggestedIds = [...typeCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id)
        .slice(0, 8);
      const exercises = await fastify.prisma.exercise.findMany({
        where: { id: { in: [...new Set([...recentIds, ...suggestedIds])] } },
      });
      const byId = new Map(exercises.map((e) => [e.id, e]));
      const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((e) => e != null);
      return { data: { recent: pick(recentIds), suggested: pick(suggestedIds) } };
    },
  });

  // GET /exercises/:id
  fastify.get('/exercises/:id', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { id } = req.params as any;
      const exercise = await exerciseService.getExerciseById(fastify, id);
      return { data: exercise };
    },
  });

  // POST /exercises
  fastify.post('/exercises', {
    preHandler: [fastify.authenticate],
    handler: async (req, reply) => {
      const body = createExerciseSchema.parse(req.body);
      const exercise = await exerciseService.createExercise(fastify, req.user.sub, body, req.user.isAdmin);
      return reply.code(201).send({ data: exercise });
    },
  });

  // PATCH /exercises/:id
  fastify.patch('/exercises/:id', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { id } = req.params as any;
      const body = updateExerciseSchema.parse(req.body);
      const exercise = await exerciseService.updateExercise(fastify, req.user.sub, id, body, req.user.isAdmin);
      return { data: exercise };
    },
  });

  // DELETE /exercises/:id
  fastify.delete('/exercises/:id', {
    preHandler: [fastify.authenticate],
    handler: async (req, reply) => {
      const { id } = req.params as any;
      await exerciseService.deleteExercise(fastify, req.user.sub, id, req.user.isAdmin);
      return reply.code(204).send();
    },
  });

  // POST /exercises/:id/merge — fold this exercise into another for the
  // signed-in user: their sets, notes, preference and PRs move to `intoId`.
  fastify.post('/exercises/:id/merge', {
    preHandler: [fastify.authenticate],
    handler: async (req) => {
      const { id } = req.params as any;
      const { intoId } = z.object({ intoId: z.string().uuid() }).parse(req.body);
      const data = await mergeExercise(fastify, req.user.sub, id, intoId);
      return { data };
    },
  });
}
