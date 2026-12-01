# IT department KPI workflow test data — ITQA1130

This is a **fill-in guide**, not a record of data already created. Run it in the active company on or after **30 November 2026**, using the **Information Technology** department and `Africa/Dar_es_Salaam`. The `ITQA1130` prefix distinguishes this run from earlier Claims and policy QA data. Search for an exact name before creating it; reuse an existing matching test record rather than duplicating it. Record generated IDs in the run sheet below. Do not enter account passwords into this document.

## People and ownership

| Person | Role in this run | Directory details |
| --- | --- | --- |
| HR test account | Creates periods, scoring policy, scorecard template, evaluation template and cycle; performs HR review | HR role in the active company |
| Jasson Kalemera | Creates and manages IT KPI definitions, assignments and scorecards; reviews achievements and evaluations | IT manager, employee `AIC-EMP-1002` |
| Bosco Odillo | Records activities, submits and corrects results, completes self-review and acknowledges evaluation | IT employee `AIC-EMP-1003`; reports to Jasson |
| Inocent Ditrick | Second IT employee for manager-scope and genuinely missing-result checks | IT employee `AICL/00009`; reports to Jasson |

Select people from the directory; do not type a display name without choosing its result. Filbert Msaki is also in IT, but has no manager recorded, so leave him out of this manager-scope run. HR management of KPI definitions is optional here; **Jasson** is the owner of definition creation and assignment. HR owns the setup tasks that require HR permissions.

## Run sheet

| Record | Name / code | ID | Result / issue |
| --- | --- | --- | --- |
| Main period | ITQA1130 IT operations | | |
| Return-path period | ITQA1130 IT incident follow-up | | |
| KPI A | ITQA1130 Service desk tickets resolved | | |
| KPI B | ITQA1130 Backup job success rate | | |
| KPI C | ITQA1130 Priority incident restoration time | | |
| KPI D | ITQA1130 Security patch compliance | | |
| Scoring policy | ITQA1130 weighted IT policy | | |
| Scorecard template | ITQA1130 IT delivery template | | |
| Bosco weighted scorecard | ITQA1130 Bosco IT delivery | | |
| Bosco status-only scorecard | ITQA1130 Bosco incident follow-up | | |
| Evaluation template / cycle / evaluation | ITQA1130 IT monthly review | | |

## 1. HR — create two reporting periods

Open **KPI Management → Reporting periods → Create reporting period**.

| Field | Main period | Return-path period |
| --- | --- | --- |
| Name | `ITQA1130 IT operations · 30 Nov–6 Dec 2026` | `ITQA1130 IT incident follow-up · 30 Nov–7 Dec 2026` |
| Frequency | Monthly | Monthly |
| Start date | `2026-11-30` | `2026-11-30` |
| End date | `2026-12-06` | `2026-12-07` |
| Time zone | `Africa/Dar_es_Salaam` | `Africa/Dar_es_Salaam` |

These are deliberately short QA windows, not a production monthly calendar. The periods overlap, but their KPI definitions are distinct. Check the new rows appear without a page refresh; confirm Table, Cards and Timeline show the same dates and that the timeline alone scrolls horizontally if needed. A missing time zone must remain visibly unconfigured rather than receiving an inferred default.

## 2. Jasson — create and publish four IT KPIs

Open **KPI Library → Create KPI**. Enter each row below, use the automatically generated identifier, set department classification to **Information Technology**, and **Save & publish**. Each KPI is **Monthly**. Choose the main period for A/B and the return-path period for C/D. Do not use Claims categories or policy-renewal language.

| Field | A — service desk | B — backups | C — incident restoration | D — patch compliance |
| --- | --- | --- | --- | --- |
| Name | `ITQA1130 Service desk tickets resolved` | `ITQA1130 Backup job success rate` | `ITQA1130 Priority incident restoration time` | `ITQA1130 Security patch compliance` |
| Category | IT Service Delivery | Infrastructure | Incident Management | Security |
| Strategic objective | Restore employee productivity promptly | Keep recoverable backups | Reduce critical service downtime | Keep managed endpoints secure |
| Description | Count tickets resolved and closed during this period. | Percentage of scheduled backup jobs completed successfully. | Average hours to restore priority incidents in this period. | Percentage of managed endpoints with required patches applied. |
| Measurement type | Number | Percentage | Duration | Percentage |
| Direction | Higher is better | Higher is better | Lower is better | Higher is better |
| Unit | tickets | `%` | hours | `%` |
| Preferred period | Main | Main | Return path | Return path |

Expected: four Published definitions appear immediately, with categories usable as filters. Codes should derive from names; record the actual generated codes. Confirm the selected preferred period persists after opening each definition. A manager sees their own definitions; another manager's private definitions should not leak into Jasson's library.

## 3. HR — publish the weighted scoring policy

Open **Scoring policies → Create scoring policy** and complete each step.

| Field | Value |
| --- | --- |
| Name | `ITQA1130 weighted IT policy` |
| Identifier | Use the generated identifier, expected `ITQA1130_WEIGHTED_IT_POLICY` |
| Method | Weighted score |
| Minimum / maximum / cap | `0` / `100` / `100` |
| Decimal places | `2` |
| Exact-target tolerance | `0` |
| Missing result | Block scoring |
| Not applicable result | Block scoring |
| Rating bands | Unsatisfactory `0–60`; Needs Improvement `60–70`; Satisfactory `70–80`; Good `80–90`; Excellent `90–100` |
| Qualitative rubric | Leave empty; this test uses numeric results |

Choose **Publish** at the final step. Confirm the policy is immediately selectable for a scorecard. The UI must not treat the band endpoints as gaps or overlaps. If policy creation is denied for Jasson, use HR as above and record the role-specific response.

## 4. Jasson — create assignments and revise a target

Open **KPI Assignments → Assign KPI**. Use the preferred period carried by each definition. Select **employee** subjects, not department-wide subjects.

| Employee | KPI | Initial target | Manager |
| --- | --- | --- | --- |
| Bosco | A — tickets resolved | `18` tickets | Jasson |
| Bosco | B — backup success | `100`% | Jasson |
| Bosco | C — restoration time | `4` hours | Jasson |
| Bosco | D — patch compliance | `95`% | Jasson |
| Inocent | D — patch compliance | `95`% | Jasson |

Revise **Bosco's A target** from `18` to `20`, with reason `ITQA1130: two additional service desk tickets allocated`. The final test target for A is **20**. Confirm the original target, revision reason, assigner and assignment date remain visible. Bosco should see four active assignments across the two periods; Inocent has one. Search the assignment listing by employee name, KPI and period. Confirm notifications for assignment and target change reach the permitted employee channels, including after a later login.

## 5. Bosco — record activities, then submit official results

In **My Performance → My KPIs**, open A. Record these supporting activities in the activity journal:

| Field | Activity A1 | Activity A2 |
| --- | --- | --- |
| Date | `2026-11-30` | `2026-11-30` |
| Title | `ITQA1130 Access and device tickets` | `ITQA1130 Network support tickets` |
| Work performed | `Resolved eight account-access and device setup tickets.` | `Resolved eight connectivity and printer tickets.` |
| Measured result | `8` tickets | `8` tickets |
| Comments | `Ticket references verified in the service desk.` | `Closures confirmed with requesters.` |
| Evidence | Optional small private PDF or PNG | Optional small private PDF or PNG |

The journal should show **2 activities**. Select **Submit KPI**, enter official actual **`16` tickets**, and comment `Sixteen tickets resolved; eight access/device and eight network support.` Save a draft, check it is editable, then submit. The official result is a separate submission; the journal must not silently calculate or fill it.

Open B and record one activity dated `2026-11-30`: title `ITQA1130 Backup verification`, description `Checked scheduled backup jobs and restore logs; 90 of 100 jobs succeeded.`, measured result `90`, comment `100 scheduled jobs in the audit sample.` Submit official actual **`90`%**, comment `90 of 100 scheduled backup jobs completed successfully.` Submit to manager.

Expected: A and B each appear in Achievement Reviews as submitted. A's actual is `16`, B's actual is `90`; neither is an automatically aggregated activity total. If a genuine `0` is entered in another test, it must display as zero rather than as missing.

## 6. Jasson — approve the main-period results

In **Achievement Reviews**, search for Bosco and inspect both submitted records. Check target, actual, employee comments, activity journal and any evidence. Start review if offered, then approve:

| KPI | Feedback |
| --- | --- |
| A | `ITQA1130: sixteen ticket closures checked against the service desk.` |
| B | `ITQA1130: backup audit confirms ninety successful jobs out of one hundred.` |

Expected: both records remain available under **All** and **Approved** after Awaiting review drops to zero. Bosco sees the decision notifications. Manager review of A/B does not approve C/D or Inocent's assignment.

## 7. HR template, Jasson weighted scorecard

HR creates and publishes **Scorecard Templates → ITQA1130 IT delivery template**. Set mode **Weighted evaluation**, include published A at **60%** and B at **40%**, and select the published ITQA1130 scoring policy. The weights must total 100%. If the template form requires an identifier, use its generated value. Confirm `60 + 30` cannot publish.

Jasson creates Bosco's scorecard from that template, or through **Scorecards → Create scorecard** if testing the manual route. Use:

| Field | Value |
| --- | --- |
| Name | `ITQA1130 Bosco IT delivery` |
| Identifier | Automatically generated from the name |
| Description | `IT service desk and backup delivery for the main QA period.` |
| Subject | Employee → Bosco Odillo |
| Reporting period | ITQA1130 IT operations |
| Responsible manager | Jasson Kalemera |
| Mode / policy | Weighted evaluation / published ITQA1130 policy |
| A | Required, weight `60` |
| B | Required, weight `40` |

Save and publish. Before approval, an unapproved result must not count as an approved score. After both approvals, expect **100% weighted data completeness**. With the specified standard higher-is-better policy, A contributes `16 ÷ 20 × 60 = 48.00`, B contributes `90 ÷ 100 × 40 = 36.00`, and the live approved score is **84.00%** (Good). Compare every displayed contribution with the authoritative API result; do not change stored values to force the example. Verify the scorecard appears once in Bosco's collection and opens the correct detail record.

## 8. Bosco and Jasson — return, resubmit and missing data

Bosco opens C in the return-path period. Record one activity dated `2026-11-30`, title `ITQA1130 Priority incident timing audit`, description `Checked restoration timestamps for the critical outage.`, measured result `6` hours, comment `Two timestamps need confirmation.` Submit official actual **`6` hours** with comment `Initial restoration-time average; awaiting confirmation of two log entries.`

Jasson opens C in **Achievement Reviews**, starts review and selects **Return for correction**. Feedback: `ITQA1130: verify the two missing restoration timestamps and recalculate the average.` Bosco must see the returned record and manager feedback, revise the actual to **`3.5` hours**, comment `Recalculated using the verified incident log timestamps.`, and resubmit. Jasson approves with `ITQA1130: revised incident timing verified.` Check that revision 1 (`6` hours, returned) and revision 2 (`3.5` hours, approved) remain in history. The score for this lower-is-better KPI must come from the backend policy; do not infer it from actual ÷ target.

Leave **Bosco's D** and **Inocent's D** without submissions. These are missing results, not zero results. They should not appear in Awaiting review. Jasson creates a second Bosco scorecard named `ITQA1130 Bosco incident follow-up`, mode **Strategic status only**, return-path period, C and D both required with weight `0`, no weighted policy. Publish it. C should show an approved result; D should remain awaiting data. The screen should show **1 of 2 approved results** rather than inventing a combined score. Inocent's assignment should appear in Jasson's reporting team but never in Bosco's personal pages.

## 9. HR, Bosco and Jasson — evaluation lifecycle

HR creates and publishes evaluation template `ITQA1130 IT monthly review` with competencies **Technical execution**, **Service reliability**, and **Communication**. Use scale `1:Below Expectations`, `2:Needs Improvement`, `3:Meets Expectations`, `4:Exceeds Expectations`, `5:Outstanding`; require HR review.

HR creates a cycle draft named `ITQA1130 December IT review`, Monthly, using the **main period** and published template. Start `2026-11-30`, end `2026-12-06`; soft deadlines: employee `2026-12-02`, manager `2026-12-03`, HR `2026-12-04`, acknowledgement `2026-12-05`. Open the cycle and enroll **Bosco** with manager **Jasson** and Bosco's **published weighted scorecard**. Do not use the incomplete status-only card for this evaluation.

Bosco saves and submits self-assessment:

| Field | Value |
| --- | --- |
| Key achievements | `Resolved sixteen service desk tickets and verified ninety successful scheduled backups.` |
| Challenges | `Two additional tickets were assigned after initial planning.` |
| Observations | `Service desk and backup logs made the results traceable.` |
| Development needs | `Improve backup exception follow-up.` |
| Future goals | `Resolve twenty tickets and reach full backup success next period.` |
| Overall comments | `ITQA1130 employee self-assessment.` |
| Competency ratings | Technical execution `4`; Service reliability `3`; Communication `3` |

Jasson saves and submits manager review: strengths `Traceable ticket handling`, development needs `Earlier backup-failure escalation`, feedback `Good service delivery with backup reliability still below target`, recommendations `Review backup job failures each morning`, ratings `4`, `3`, `3`. HR review comment: `ITQA1130: approved KPI evidence and reviews checked.` HR approves and finalizes; Bosco acknowledges with `ITQA1130: review received.` The finalized scorecard snapshot should retain **84.00%** if that was the authoritative live score at finalization.

## 10. Jasson and Bosco — approved correction after finalization

Jasson returns to approved A, selects **Create correction draft** and confirms. Bosco receives a notification and sees a draft revision. Bosco changes the official actual from `16` to **`18` tickets**, comment `Two additional ticket closures were verified after the review.`, then submits. Jasson approves with `ITQA1130: two additional ticket closures verified.`

Under the same policy, the **live** weighted score becomes `18 ÷ 20 × 60 + 90 ÷ 100 × 40 = 90.00%` (Excellent). The **finalized evaluation** must retain its original **84.00%** snapshot. Confirm approved revision history, notifications and the live-versus-snapshot distinction. A correction draft is not the same as returning a submitted result: this step starts from an already approved result.

## 11. Reporting, permissions and presentation checks

- **My Performance:** Bosco sees four assigned KPIs in the correct periods, two scorecards, approval history and his evaluation. He must not see Inocent's assignment or data.
- **Manager dashboard / reporting team:** Jasson sees Bosco and Inocent in IT. Inocent's missing result stays missing. Search by employee name and use the correct scorecard navigation.
- **KPI Insights and Reports:** Filter to IT, Bosco and the two periods. Check that the report uses employee names, actual approved values, two scorecards and the finalized evaluation snapshot. Export PDF and Excel if enabled.
- **Notifications:** Check assignment, target revision, submission, return, approval, correction draft, correction approval and evaluation events in the bell and configured external channels. Sign out before one event, then sign back in to confirm the event persists. A notification link to a dialog must bring the dialog to the foreground.
- **Negative validation:** Publishing a KPI without a preferred period, a weighted card with weights other than 100%, duplicate assignment for the same employee/KPI/period, unauthorized employee access, and cross-company record access should produce clear validation or authorization messages, never a server 500.
- **Presentation:** Test light/dark themes, narrow/mobile width, search/filter behavior, empty/missing values, genuine zero values, scorecard Grid/List and reporting period Table/Cards/Timeline. All visual scores must match API values.

## Execution log

| Step | Actor | Record ID | Expected | Actual / issue / screenshot |
| --- | --- | --- | --- | --- |
| Periods | HR | | Two selectable ITQA1130 periods | |
| Definitions | Jasson | | Four published IT definitions | |
| Policy / template | HR | | Published and selectable | |
| Assignments | Jasson | | Five assignments; A target history | |
| Activities / submissions | Bosco | | A/B approved, C returned then approved, D missing | |
| Scorecards | Jasson / Bosco | | Weighted 84 → 90; status-only 1 of 2 | |
| Evaluation | All three | | Finalized snapshot remains 84 | |
| Reports / notifications | All three | | Authorized data and persistent events | |

Stop a dependent chain at the first unexpected response, record its ID and screenshot, and continue independent checks. The backend score response is authoritative if scoring rules differ from the arithmetic examples above.
