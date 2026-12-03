import Link from "next/link"

export type FieldVisitReference = {
  id: number
  visitPlanId: number | null
  name: string
  outcome: string | null
}

export function FieldVisitReferences({
  visits,
  manager = false,
}: {
  visits: FieldVisitReference[]
  manager?: boolean
}) {
  if (visits.length === 0) return null
  const baseUrl = manager ? "/dashboard/official-duty/field/visits" : "/dashboard/official-duty/my-field/visits"
  return (
    <section aria-label="Completed field visits" className="space-y-2">
      <h3 className="font-semibold">Completed field visits ({visits.length})</h3>
      <ul className="divide-y divide-border border-y border-border">
        {visits.map((visit) => (
          <li key={visit.id} className="space-y-1 py-2">
            <Link className="text-sm font-medium text-primary underline" href={visit.visitPlanId ? `${baseUrl}?plan=${visit.visitPlanId}` : baseUrl}>
              {visit.name}
            </Link>
            {visit.outcome ? <p className="text-sm text-muted-foreground">{visit.outcome}</p> : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
