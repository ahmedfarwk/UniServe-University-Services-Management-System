import { cache } from "react";

import type { PrismaClient } from "@/generated/prisma/client";

/** An active Service with where its requests go, or null if it isn't taking requests. */
export const getServiceForRequest = cache(async (db: PrismaClient, serviceId: number) =>
  db.service.findFirst({
    where: { id: serviceId, isActive: true },
    select: {
      id: true,
      name: true,
      description: true,
      requiresLocation: true,
      category: { select: { name: true, department: { select: { name: true } } } },
    },
  }),
);
