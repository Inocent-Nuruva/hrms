"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight20Regular, ChartMultiple24Regular, CheckmarkCircle16Regular, ClipboardTask20Regular } from "@fluentui/react-icons";
import type { Scorecard } from "@/lib/scorecard-api";
import { ResizableTable, type Column } from "@/components/ui/resizable-table";
import { KpiStatusBadge } from "./kpi-page-elements";
import { scorecardDisplay, type ScorecardCollectionView } from "./scorecard-collection-model";
import styles from "./scorecard-collection.module.css";

const SEGMENTS = Array.from({ length: 40 }, (_, index) => index);

function ScoreRing({ progress }: { progress: number }) {
  return <span className={`relative grid size-[52px] shrink-0 place-items-center ${styles.ring}`} aria-hidden="true">
    <svg viewBox="0 0 80 80" className="absolute inset-0 size-full">
      {SEGMENTS.map((index) => <line
        key={index}
        x1="40" y1="3" x2="40" y2="11"
        transform={`rotate(${index * 9} 40 40)`}
        className={index < Math.round(progress / 100 * SEGMENTS.length) ? styles.ringActive : styles.ringInactive}
        strokeWidth="2.6" strokeLinecap="round"
      />)}
    </svg>
    <ChartMultiple24Regular className="relative size-4" />
  </span>;
}

export function ScorecardPreviewCard({ scorecard }: { scorecard: Scorecard }) {
  const display = scorecardDisplay(scorecard);
  return <Link
    href={`/dashboard/me/scorecards/${scorecard.id}`}
    aria-label={`View ${display.name} scorecard`}
    data-scorecard-card
    className={styles.card}
  >
    <article className="flex h-full min-w-0 flex-col gap-2.5 p-3.5 sm:p-4">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={styles.iconTile}><ClipboardTask20Regular aria-hidden="true" /></span>
          <span className="min-w-0 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">{display.periodName}</span>
        </div>
        <KpiStatusBadge status={display.status} />
      </div>

      <div className="min-w-0">
        <h3 className="break-words text-base font-semibold leading-snug text-foreground [overflow-wrap:anywhere]">{display.name}</h3>
        {display.secondaryLabel && <p className="mt-0.5 break-words text-xs text-muted-foreground [overflow-wrap:anywhere]">{display.secondaryLabel}</p>}
      </div>

      <div className={styles.performance} data-scorecard-performance>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <div className="min-w-0"><p className="text-xs">{display.scoreLabel}</p><p data-scorecard-score className={`mt-0.5 ${styles.score}`}>{display.scoreText}</p></div>
          {scorecard.currentVersion.mode === "weighted" && <ScoreRing progress={display.scoreProgress} />}
        </div>
        <div className={`mt-2 ${styles.track}`} aria-hidden="true"><div data-scorecard-progress className={styles.fill} style={{ width: `${display.scoreProgress}%` }} /></div>
      </div>

      <dl className="grid grid-cols-2 gap-3 py-0.5">
        <div className="min-w-0"><dt className="text-xs text-muted-foreground">{display.completenessLabel}</dt><dd className="mt-0.5 flex items-center gap-1 text-lg font-semibold leading-tight tabular-nums text-foreground">{display.completenessText}{display.isComplete && <CheckmarkCircle16Regular aria-label="Complete" className="shrink-0 text-[var(--success)]" />}</dd><div className={`mt-1.5 ${styles.track}`} aria-hidden="true"><div className={`${styles.fill} ${styles.successFill}`} style={{ width: `${display.completenessProgress}%` }} /></div></div>
        <div className="min-w-0 border-l border-border pl-3"><dt className="text-xs text-muted-foreground">KPIs included</dt><dd className="mt-0.5 text-lg font-semibold leading-tight tabular-nums text-foreground">{display.kpiCount}</dd></div>
      </dl>

      <div className={`mt-auto flex min-w-0 items-center justify-between gap-2 pt-2.5 text-xs ${styles.footer}`}>
        <span className="min-w-0 text-muted-foreground">#{String(scorecard.id).padStart(3, "0")} · V{scorecard.currentVersion.version}</span>
        <span className={`inline-flex shrink-0 items-center gap-1 font-semibold ${styles.action}`}>View scorecard <ArrowUpRight20Regular aria-hidden="true" className="size-4" /></span>
      </div>
    </article>
  </Link>;
}

export function ScorecardCollection({ scorecards, view, label }: { scorecards: Scorecard[]; view: ScorecardCollectionView; label: string }) {
  const router = useRouter();
  const columns: Column<Scorecard>[] = [
    { key: "name", label: "Scorecard", defaultWidth: 250, sortable: true, sortValue: (row) => scorecardDisplay(row).name, render: (row) => <><Link href={`/dashboard/me/scorecards/${row.id}`} onClick={(event) => event.stopPropagation()} className={styles.tableLink}>{scorecardDisplay(row).name}</Link><span className="block text-xs text-muted-foreground">#{String(row.id).padStart(3, "0")} · V{row.currentVersion.version}</span></> },
    { key: "period", label: "Reporting period", defaultWidth: 240, sortable: true, sortValue: (row) => row.period?.startDate ?? "", render: (row) => scorecardDisplay(row).periodName },
    { key: "score", label: "Approved score", defaultWidth: 155, render: (row) => <span className="font-semibold tabular-nums">{scorecardDisplay(row).scoreText}</span> },
    { key: "completeness", label: "Data status", defaultWidth: 145, render: (row) => <span className="tabular-nums">{scorecardDisplay(row).completenessText}</span> },
    { key: "kpis", label: "KPIs", defaultWidth: 95, render: (row) => <span className="tabular-nums">{scorecardDisplay(row).kpiCount}</span> },
    { key: "status", label: "Status", defaultWidth: 145, render: (row) => <KpiStatusBadge status={scorecardDisplay(row).status} /> },
  ];
  return <section aria-label={label} data-scorecard-collection className={styles.collection}>
    {view === "grid"
      ? <div className={styles.grid} data-scorecard-grid>{scorecards.map((scorecard) => <ScorecardPreviewCard key={scorecard.id} scorecard={scorecard} />)}</div>
      : <ResizableTable title={label} data={scorecards} columns={columns} getRowId={(row) => String(row.id)} rowDataAttribute="data-scorecard-list-row" onRowSelect={(_, row) => { if (row) router.push(`/dashboard/me/scorecards/${row.id}`); }} itemsPerPage={20} showExport={false} showToolbar={false} enableColumnVisibility storageKey={`my-scorecards-${label.toLowerCase().replaceAll(" ", "-")}`} compact modern fluent wrapCells pinFirstColumn frameClassName="rounded-none border-0 shadow-none" />}
  </section>;
}
