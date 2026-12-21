"use client";

import {
  type ChangeEvent,
  type MouseEvent,
  type ReactElement,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import Image from "next/image";
import { Button } from "@nocoo/basalt/components/button";
import { ConfirmDialog, useConfirm } from "@nocoo/basalt/components/confirm-dialog";
import { FilterBar } from "@nocoo/basalt/components/filter-bar";
import { Input } from "@nocoo/basalt/components/input";
import { toast } from "@nocoo/basalt/components/toast";
import { UploadQueue, type UploadFile } from "@nocoo/basalt/components/upload-queue";
import {
  Calendar,
  Copy,
  File,
  FileArchive,
  FileAudio,
  FileCode2,
  FileText,
  FileVideo,
  HardDrive,
  ImageIcon,
  RulerIcon,
  Trash2,
  Upload,
  X,
} from "@nocoo/basalt/icons";
import { ImageLightbox } from "@/components/image-lightbox";
import type { YearCount } from "@/data/entities/media";
import { formatFileSize } from "@/models/backup";
import type { Attachment } from "@/models/types";
import { AdminPageSkeleton } from "./loading-skeleton";
import { useMediaUpload } from "./media-library-upload";
import { AdminPageHeader } from "./page-header";
import { FilterSelect, MONTH_LABELS, MONTHS } from "./post-filters";

export interface MediaWithUrl extends Attachment {
  url: string;
}

const EMPTY = { search: "", mimeType: "", year: "", month: "", sort: "created_at-desc" };
type Filters = typeof EMPTY;
type Opts = ReadonlyArray<readonly [string, string]>;
type Action = readonly [string, typeof Copy, () => void, boolean];
type Props = {
  initialMedia: MediaWithUrl[];
  initialTotal: number;
  initialYearCounts: YearCount[];
};

const MIME_OPTS: Opts = ["JPEG", "PNG", "WebP", "GIF", "SVG"].map((l) => [
  `image/${l.toLowerCase()}`,
  l,
]);
const SORT_OPTS: Opts = [
  ["created_at-desc", "最新优先"],
  ["created_at-asc", "最早优先"],
  ["size-desc", "最大优先"],
  ["size-asc", "最小优先"],
  ["filename-asc", "名称 A–Z"],
];
const MONTH_OPTS: Opts = MONTHS.map((m) => [String(m), MONTH_LABELS[m]]);
const UPLOAD_LABELS = {
  queued: "等待上传",
  uploading: "上传中…",
  success: "已上传",
  error: "失败",
  cancelled: "已取消",
};
const DATE_FMT: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" };
const GRID_SIZES =
  "(max-width: 640px) 33vw, (max-width: 768px) 20vw, (max-width: 1024px) 12.5vw, (max-width: 1280px) 10vw, (max-width: 1536px) 8.3vw, 6.25vw";
const CARD_CLS =
  "group relative aspect-square cursor-pointer overflow-hidden rounded-[var(--radius-sm)] border border-basalt-border bg-basalt-secondary";
const BTN_CLS = "flex items-center justify-center rounded p-1 transition-colors hover:bg-white/20";
const BTN_D = `${BTN_CLS} ml-auto text-red-400 hover:text-red-300`;
const BTN_N = `${BTN_CLS} text-white/80 hover:text-white`;
const IMG_CLS = "object-cover transition-transform group-hover:scale-105";
const CLOSE_CLS = "rounded p-1 text-basalt-muted-foreground hover:text-basalt-foreground";
const ICON_SM = "h-3.5 w-3.5 shrink-0";
const Q_CLS = "min-w-[180px] flex-1";

const isImg = (m: string) => m.startsWith("image/") && !m.includes("svg");
const fmtDate = (s: number) => new Date(s * 1000).toLocaleDateString(undefined, DATE_FMT);
const isFiltered = (f: Filters) =>
  Boolean(f.search || f.mimeType || f.year || f.sort !== EMPTY.sort);
const stop = (fn: () => void) => (e: MouseEvent) => {
  e.stopPropagation();
  fn();
};
const metaRow = (icon: ReactElement, text: string) => (
  <div className="flex items-center gap-2">
    {icon}
    <span className="truncate">{text}</span>
  </div>
);

function buildQuery(f: Filters, page: number) {
  const [sortBy, sortOrder] = f.sort.split("-");
  const sp = new URLSearchParams({ page: String(page), page_size: "120" });
  if (f.search) sp.set("search", f.search);
  if (f.mimeType) sp.set("mime_type", f.mimeType);
  if (f.year) sp.set("year", f.year);
  if (f.year && f.month) sp.set("month", f.month);
  if (sortBy !== "created_at") sp.set("sort_by", sortBy);
  if (sortOrder !== "desc") sp.set("sort_order", sortOrder);
  return sp.toString();
}

function FileIcon({ mime, className }: { mime: string; className?: string }): ReactElement {
  if (mime.startsWith("image/")) return <ImageIcon className={className} />;
  if (mime.startsWith("audio/")) return <FileAudio className={className} />;
  if (mime.startsWith("video/")) return <FileVideo className={className} />;
  if (mime === "application/pdf") return <FileText className={className} />;
  if (/^application\/(zip|x-rar-compressed|gzip|x-7z-compressed|x-tar)$/.test(mime))
    return <FileArchive className={className} />;
  return <File className={className} />;
}

export function MediaLibrary({ initialMedia, initialTotal, initialYearCounts }: Props) {
  const { confirm, dialogProps } = useConfirm();
  const [data, setData] = useState({ items: initialMedia, total: initialTotal });
  const [load, setLoad] = useState<"idle" | "fetch" | "more">("idle");
  const [preview, setPreview] = useState<MediaWithUrl | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [q, setQ] = useState("");
  const pageRef = useRef(1);
  const isFirst = useRef(true);

  const onComplete = useCallback(
    (m: MediaWithUrl) => setData((d) => ({ items: [m, ...d.items], total: d.total + 1 })),
    [],
  );
  const { queue, uploading, dragOver, dismissQueue, ...dragProps } = useMediaUpload(onComplete);

  const fetchMedia = useCallback(async (f: Filters, page: number, append: boolean) => {
    setLoad(append ? "more" : "fetch");
    try {
      const res = await fetch(`/api/media?${buildQuery(f, page)}`);
      if (!res.ok) return;
      const { media, total } = await res.json();
      setData((d) => ({ items: append ? [...d.items, ...media] : media, total }));
      pageRef.current = page;
    } finally {
      setLoad("idle");
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setFilters((v) => (v.search === q ? v : { ...v, search: q })), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (isFirst.current) isFirst.current = false;
    else void fetchMedia(filters, 1, false);
  }, [filters, fetchMedia]);

  const setF = (patch: Partial<Filters>) => setFilters((v) => ({ ...v, ...patch }));
  const setK = (k: keyof Filters) => (v: string) => setF({ [k]: v });
  const copy = (text: string) =>
    void navigator.clipboard
      .writeText(text)
      .then(() => toast.success("已复制！"))
      .catch(() => undefined);
  const del = (item: MediaWithUrl) => {
    setPreview(null);
    void confirm({
      title: "删除",
      description: "确定删除此图片？该操作将从存储中永久移除。",
      confirmLabel: "删除",
      cancelLabel: "取消",
      variant: "destructive",
      onConfirm: async () => {
        const res = await fetch(`/api/media/${item.id}`, { method: "DELETE" });
        if (!res.ok) return void toast.danger("删除图片失败");
        setData((d) => ({ items: d.items.filter((m) => m.id !== item.id), total: d.total - 1 }));
        toast.success("图片已删除");
      },
    });
  };
  const actionsFor = (item: MediaWithUrl): readonly Action[] => [
    ["复制链接", Copy, () => copy(item.url), false],
    ["复制 Markdown", FileCode2, () => copy(`![${item.filename}](${item.url})`), false],
    ["删除", Trash2, () => del(item), true],
  ];

  const { items: media, total } = data;
  const [fetching, loading, filtered] = [load === "fetch", load === "more", isFiltered(filters)];
  const done = queue.filter((i) => i.status === "success").length;
  const errs = queue.filter((i) => i.status === "error").length;
  const uploadFiles: UploadFile[] = queue.map(({ id, name, size, status, errorMessage }) => ({
    id,
    name,
    size,
    status: status === "pending" ? "queued" : status,
    ...(errorMessage ? { error: errorMessage } : {}),
  }));
  const yearOpts: Opts = initialYearCounts.map((y) => [String(y.year), `${y.year} (${y.count})`]);
  const onQ = (e: ChangeEvent<HTMLInputElement>) => setQ(e.target.value);
  const onYear = (year: string) => setF({ year, ...(year ? {} : { month: "" }) });
  const clearFilters = () => {
    setQ("");
    setFilters(EMPTY);
  };
  const selects: ReadonlyArray<[string, (v: string) => void, Opts, string, boolean?]> = [
    [filters.mimeType, setK("mimeType"), MIME_OPTS, "所有类型"],
    [filters.year, onYear, yearOpts, "全部年份"],
    [filters.month, setK("month"), MONTH_OPTS, "全部月份", !filters.year],
    [filters.sort, setK("sort"), SORT_OPTS, ""],
  ];

  const renderTile = (item: MediaWithUrl) => {
    const alt = item.alt_text ?? item.filename;
    return (
      <div key={item.id} onClick={() => setPreview(item)} className={CARD_CLS}>
        {isImg(item.mime_type) ? (
          <Image src={item.url} alt={alt} fill sizes={GRID_SIZES} className={IMG_CLS} />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-basalt-muted-foreground">
            <FileIcon mime={item.mime_type} className="h-8 w-8" />
            <span className="max-w-full truncate px-1.5 text-3xs">
              {item.filename.split(".").pop()?.toUpperCase()}
            </span>
          </div>
        )}
        <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 via-black/20 to-transparent p-1.5 opacity-0 transition-opacity group-hover:opacity-100">
          <p className="truncate text-2xs font-medium leading-tight text-white">{item.filename}</p>
          <div className="mt-0.5 flex items-center gap-1.5 text-3xs text-white/70">
            {item.size != null && <span>{formatFileSize(item.size)}</span>}
            <span>{fmtDate(item.created_at)}</span>
          </div>
          <div className="mt-1 flex items-center gap-0.5">
            {actionsFor(item).map(([title, Icon, run, d]) => (
              <button
                key={title}
                type="button"
                title={title}
                onClick={stop(run)}
                className={d ? BTN_D : BTN_N}
              >
                <Icon className="h-3 w-3" />
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const filterBar = (
    <FilterBar label="筛选媒体" active={filtered} clearLabel="重置" onClear={clearFilters}>
      <Input size="sm" value={q} onChange={onQ} placeholder="搜索文件..." className={Q_CLS} />
      {selects.map(([value, onValueChange, options, emptyLabel, disabled], i) => (
        <FilterSelect
          key={i}
          {...{ value, onValueChange, options }}
          {...(emptyLabel ? { emptyLabel } : { placeholder: "排序" })}
          {...(disabled !== undefined ? { disabled } : {})}
        />
      ))}
    </FilterBar>
  );

  const fallbackPreview =
    preview && !isImg(preview.mime_type) ? (
      <div className="flex flex-col items-center justify-center gap-3 text-basalt-muted-foreground">
        <FileIcon mime={preview.mime_type} className="h-16 w-16" />
        <span className="text-sm font-medium">{preview.filename}</span>
      </div>
    ) : undefined;

  const previewBody = preview && (
    <>
      <h3 className="truncate text-sm font-semibold text-basalt-foreground">{preview.filename}</h3>
      <div className="flex flex-col gap-2.5 text-xs text-basalt-muted-foreground">
        {metaRow(<FileIcon mime={preview.mime_type} className={ICON_SM} />, preview.mime_type)}
        {preview.size != null &&
          metaRow(<HardDrive className={ICON_SM} />, formatFileSize(preview.size))}
        {preview.width != null &&
          preview.height != null &&
          metaRow(<RulerIcon className={ICON_SM} />, `${preview.width} x ${preview.height}`)}
        {metaRow(<Calendar className={ICON_SM} />, fmtDate(preview.created_at))}
      </div>
      <div className="mt-auto flex flex-col gap-2">
        {actionsFor(preview).map(([label, Icon, run, danger]) => (
          <Button key={label} variant={danger ? "destructive" : "outline"} size="sm" onClick={run}>
            <Icon className="h-3.5 w-3.5" />
            {label}
          </Button>
        ))}
      </div>
    </>
  );

  const queueStatus = uploading
    ? `正在上传 (${done + errs}/${queue.length})...`
    : `上传完成（成功 ${done} 个${errs > 0 ? `，失败 ${errs} 个` : ""}）`;
  const queueCard = queue.length > 0 && (
    <div className="mb-4 rounded-widget bg-basalt-secondary ring-1 ring-basalt-border/80 shadow-basalt-card">
      <div className="flex items-center justify-between border-b border-basalt-border px-4 py-2.5 text-sm font-medium text-basalt-foreground">
        <span>{queueStatus}</span>
        {!uploading && (
          <button
            type="button"
            onClick={dismissQueue}
            className={CLOSE_CLS}
            aria-label="关闭上传队列"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="max-h-48 overflow-y-auto p-3">
        <UploadQueue label="上传队列" files={uploadFiles} labels={UPLOAD_LABELS} />
      </div>
    </div>
  );
  const desc = `浏览并筛选已上传文件，${fetching ? "正在加载…" : `显示 ${media.length} / ${total} 项。`}`;
  const [emptyTitle, emptyDesc] = filtered
    ? ["无匹配结果", "请调整筛选条件。"]
    : ["暂无媒体文件", "通过文章编辑器上传图片。"];
  const loadMore = () => void fetchMedia(filters, pageRef.current + 1, true);

  return (
    <div {...dragProps} className="relative">
      {dragOver && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 rounded-widget border-2 border-dashed border-basalt-primary bg-basalt-primary/5 backdrop-blur-sm">
          <Upload className="h-10 w-10 text-basalt-primary" />
          <p className="text-sm font-medium text-basalt-primary">拖放文件上传</p>
        </div>
      )}
      {queueCard}
      <AdminPageHeader
        title="媒体库"
        description={desc}
        backHref="/admin"
        backLabel="返回管理"
        filters={filterBar}
      />
      {media.length === 0 ? (
        fetching ? (
          <AdminPageSkeleton label="正在加载媒体库" />
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <p className="text-lg font-medium text-basalt-foreground">{emptyTitle}</p>
            <p className="mt-1 text-sm text-basalt-muted-foreground">{emptyDesc}</p>
          </div>
        )
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-8 lg:grid-cols-10 xl:grid-cols-12 2xl:grid-cols-16">
          {media.map(renderTile)}
        </div>
      )}
      {media.length > 0 && media.length < total && (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" onClick={loadMore} disabled={loading} loading={loading}>
            加载更多
          </Button>
        </div>
      )}
      <ImageLightbox
        src={preview?.url ?? ""}
        alt={preview?.alt_text ?? preview?.filename ?? ""}
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        previewContent={fallbackPreview}
      >
        {previewBody}
      </ImageLightbox>
      <ConfirmDialog {...dialogProps} />
    </div>
  );
}
