"use client";

import { LayerCard } from "@nocoo/basalt/components/layer-card";
import { Skeleton } from "@nocoo/basalt/components/skeleton";
import { AdminPageHeader } from "./page-header";

export interface AdminPageSkeletonProps {
  title?: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
  label?: string;
}

export function AdminPageSkeleton({
  title,
  description = "",
  backHref = "/admin",
  backLabel = "返回管理",
  label = "正在加载",
}: AdminPageSkeletonProps) {
  return (
    <div className="space-y-6">
      {title ? (
        <AdminPageHeader
          title={title}
          description={description}
          backHref={backHref}
          backLabel={backLabel}
        />
      ) : null}
      <div role="status" aria-busy="true" aria-label={label} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <LayerCard key={i} className="min-w-0">
              <LayerCard.Body className="space-y-2">
                <Skeleton className="h-3" width="48%" />
                <Skeleton className="h-7" width="38%" />
              </LayerCard.Body>
            </LayerCard>
          ))}
        </div>
        <LayerCard aria-hidden="true">
          <LayerCard.Body className="space-y-3">
            {[75, 100, 92, 85, 68].map((w) => (
              <Skeleton key={w} className="h-4" width={`${w}%`} />
            ))}
          </LayerCard.Body>
        </LayerCard>
      </div>
    </div>
  );
}
