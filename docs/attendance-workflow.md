# HRMS work schedules, shifts and attendance

This guide describes the Attendance module using the Alliance office template. The example employee and dates are illustrative. It matches the simplified Attendance menu built in December 2026. Alliance's deployed settings and employee rosters remain unverified.

## Contents

- [Set up the office week](#1-set-up-the-office-week)
- [Assign the schedule](#2-assign-the-schedule)
- [Understand which schedule wins](#3-understand-which-schedule-wins)
- [Publish Saturday rest and handle exceptions](#4-publish-saturday-rest-and-handle-exceptions)
- [Collect punches and calculate attendance](#5-collect-punches-and-calculate-attendance)
- [Follow an example week](#6-follow-an-example-week)
- [Review records and close the period](#7-review-records-and-close-the-period)
- [Troubleshoot the current workflow](#8-troubleshoot-the-current-workflow)

```mermaid
flowchart LR
    Setup[Policy, shifts and work schedule] --> Assignment[Assign a schedule]
    Assignment --> Schedule["Resolve the employee's day"]
    Exceptions[Holidays and dated roster changes] --> Schedule
    Schedule --> Summary[Calculate daily attendance]
    Punches[Biometric, web, mobile or imported punches] --> Summary
    Leave[Approved leave and official duty] --> Summary
    Summary --> Review[Review and correct records]
    Review --> Payroll[Approve, lock and send to payroll]
```

## The Attendance menu

| Menu entry | What you do there |
| --- | --- |
| **My Attendance** | Check in and out, see your history and schedule, and send correction or schedule requests from **My Requests**. |
| **Daily Attendance** | See everyone's day, with totals at the top. The toolbar provides **Export** and **Import punches**. Open **⋯** for **Rebuild a date range…**. |
| **To Review** | Corrections, schedule requests, overtime, mobile punches, punch problems and unlinked people. Each tab shows how many are waiting. |
| **Schedules** | **Calendar** shows who works when. **Assignments** sets which schedule people follow. |
| **Month Close** | Review, approve and lock a period, send it to payroll, and open the attendance reports. |
| **Settings** | Shifts, work schedules, rules, holidays, punch locations and system logs. |

Links to the old pages open the page that replaced them.

## 1. Set up the office week

A **Shift** defines the hours for one working day. A **Work Schedule** maps those shifts to days of the week. The **attendance policy** holds the rules for lateness, half days, absence and overtime. A shift or work schedule uses the policy unless you enter a different value on it. An assignment connects the employee or an organizational scope to a schedule for an effective date range.

1. Open **Attendance → Settings → Rules**. Configure the applicable attendance policy, including accepted punch methods, absence rules, overtime, corrections and holiday treatment. Set up checkpoints, geofences or Wi-Fi where required by the chosen punch method. Register and link devices and employees for biometric attendance.
2. Open **Settings → Shifts**. Check the start and end times and the work durations. Leave **Attendance rules** and **Overtime** blank to use the policy. Open a saved shift to add its breaks, including unpaid lunch.
3. Open **Settings → Work Schedules**. Create the work schedule, then open it and choose a shift or **Day off** for each day under **Weekly pattern**. For a cycle such as two days on and two off, choose the **Rotational** type and set each day of the cycle. The chosen shift supplies the working times and rules.
4. Open **Settings → Holidays**. Enter company-wide holidays and any holidays specific to a branch. Leave Management uses the same list.

To change a shift, work schedule or policy from a later date, edit it and choose a later **Effective from**. The current values stay in use until then. **Scheduled changes** on the same page lists what is waiting and lets you cancel it. The days of a weekly pattern change from today; to change them from a later date, use **Scheduled changes → Change the days from a later date**.

### Alliance office template

| Days | Shift | Scheduled hours | Unpaid break | Expected work |
| --- | --- | --- | --- | --- |
| Monday–Friday | `SHIFT-DAY` | 08:15–17:15 | 13:00–14:00 | 8 hours per day |
| Saturday | `SHIFT-SAT` | 09:00–13:00 | None | 4 hours |
| Sunday | Off day | — | — | 0 hours |

`STD-OFFICE` is the work schedule that combines these days. Its base week has **44 expected hours** in `Africa/Dar_es_Salaam` before holidays, leave, or Saturday rest. Both office shifts allow 30 minutes of arrival grace, have zero early-departure grace, and have overtime disabled. Arrival is late after **08:45** on weekdays and after **09:30** on Saturday.

[Office template](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/companies/templates/attendance.ts#L51) · [Attendance menu](../src/lib/dashboard-sections.ts#L93)

## 2. Assign the schedule

| Who needs the schedule | Where to configure it | What to enter |
| --- | --- | --- |
| Everyone without their own assignment | **Settings → Work Schedules** | Set the active `STD-OFFICE` work schedule as the **Default Work Schedule**. |
| One employee, a group, department or branch, or the whole company | **Schedules → Assignments → New assignment** | Choose who, the work schedule or shift, **Effective from** and the reason. **End the current assignment the day before** is ticked, so the new assignment replaces the old one. |
| One person on one day | **Schedules → Calendar → Week Calendar** | Click the day and choose a shift or a day off. The change applies to that day only. |
| Employees who need a dated roster | **Schedules → Calendar → Rosters** | Choose the employees, dates and shift or off day, then publish the drafts. |
| Extra hours on top of the normal day | **Schedules → Calendar → Extra Shifts & On-call** | Choose the employee, date and type, then enter the hours and reason. |

For the office week, assign `STD-OFFICE`. If you assign a single shift instead, tick its **Working days** so the employee does not get a weekday shift on Saturday or Sunday. To use different shifts on different days, choose a work schedule.

[Assignment screen](../src/components/dashboard/attendance-scope-assignments-view.tsx) · [Shift assignment resolver](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-schedule-resolver.service.ts#L586)

## 3. Understand which schedule wins

The resolver checks these sources for the employee and date, in this order.

| Priority | Schedule source | Typical use |
| --- | --- | --- |
| 1 | Change to a single day in the **Week Calendar** | A specified day or date range has a different shift or is off. |
| 2 | **Published employee roster** | An approved dated roster entry, including Saturday rest or an approved shift change. |
| 3 | **Assignment** to the employee | The employee follows one shift or work schedule. Assignments made before the assignment pages were merged count here too; a newer one made in **Schedules → Assignments** comes first. |
| 4 | **Assignment** to a group, department, branch or the company, in that order | Everyone in the group follows the same schedule. |
| 5 | Active **Default Work Schedule** | The fallback weekly pattern. |
| 6 | No applicable schedule | The policy can still supply a weekend or holiday result. A weekday without any schedule can have no daily summary. |

In attendance processing, HRMS checks hire and exit dates before computing a summary. The selected schedule can also carry a holiday flag, which affects the final attendance status according to the policy. A dated work override can still show as **Holiday** when the applicable holiday policy marks the day as a holiday. Approved leave and full-day official duty are evaluated when the daily summary is calculated.

**My Attendance → My Schedule** shows planned hours. **My Attendance → My Attendance History** shows processed punches, attendance status and worked minutes. The schedule preview can still show base hours on a day when attendance history shows approved leave or duty.

[Schedule resolver](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-schedule-resolver.service.ts#L137) · [Schedule preview](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/schedules/attendance-schedule-preview.service.ts#L34) · [Eligibility and attendance calculation](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-daily-summary.service.ts#L416)

## 4. Publish Saturday rest and handle exceptions

1. Open **Attendance → Schedules → Calendar → Rest Days**.
2. Select the **Scope**, **Month** and **Minimum in office**, the **Rest days per employee** and the weekdays to rotate.
3. Click **Preview rotation**. Review which dates are available and how many staff will be working, then click **Submit for approval**.
4. After another person approves the proposal, click **Publish rotation**. HRMS records the rest days for each eligible employee and sends a notification where configured. It uses published employee roster entries for those dates, so each employee continues to follow `STD-OFFICE` on their other normal Saturdays.
5. To move a rest Saturday, the employee submits a request from **My Attendance → My Requests → My Schedule Requests**. The approver opens **To Review → Schedule Requests**. On approval, HRMS checks the replacement Saturday and staffing before it moves the published rest entry.

The rotation planner uses future Saturdays and excludes holidays, days already off, and approved leave from availability. Employees on approved official duty or business trips can still count toward available staffing. A change to a single day in the **Week Calendar** has higher priority than the published rest day.

Use **Holidays** for a shared public holiday, an approved leave request for leave, and the official-duty workflow for duty or business trips. These are handled separately from the employee's monthly rest allocation.

[Rest day screen](../src/components/dashboard/attendance-rest-day-rotation-view.tsx) · [Publishing and staffing rules](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/schedules/attendance-rotation.service.ts#L128)

## 5. Collect punches and calculate attendance

- **Biometric:** Sync the attendance device. HRMS matches the device user to an employee and processes the punch. If a punch is missing, check **Settings → System Logs → Device Sync Logs**, then **To Review → Unlinked People**. That page has one row per person the reader recorded but HRMS could not match. Click **Link to employee** once and their past punches are added to their attendance.
- **Web or mobile:** The employee records check-in and checkout. HRMS applies the policy's checkpoint, location, device or evidence rules as configured. Review punches awaiting approval under **To Review → Mobile Punches**.
- **Import:** Open **Daily Attendance** and click **Import punches**. Upload a CSV or XLSX with employee number, attendance date, timestamp including its timezone, and punch direction. Preview the file, fix any errors, then submit it to queue processing.

The attendance engine combines processed device punches and approved mobile punches for the employee's scheduled work date. It pairs check-in and checkout, deducts the recorded break or scheduled unpaid break as applicable, and stores worked minutes, lateness, early departure, overtime and punch quality. Overnight shifts use the shift's start date for the attendance day even when checkout occurs the following morning.

The summary stores separate statuses for presence, punch completeness, arrival and departure. A valid check-in on a scheduled workday immediately shows **Present**. You can see that status alongside **Late Arrival**, **Early Departure** or **Awaiting Check-Out**. The summary also tracks worked minutes and applies the configured timekeeping thresholds.

[Punch import panel](../src/components/dashboard/attendance-punch-import-drawer.tsx) · [Punch processing and summaries](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-daily-summary.service.ts#L477) · [Status classifier](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-status-classifier.ts#L89)

## 6. Follow an example week

Asha follows `STD-OFFICE`. Her annual leave for Tuesday and official duty for Thursday are approved, and HR publishes Saturday 19 December 2026 as her monthly rest day. All times below are in `Africa/Dar_es_Salaam`.

| Date | Planned day or exception | Punches | Processed result |
| --- | --- | --- | --- |
| Mon 14 Dec | Weekday shift | 08:30–17:15 | **Present**, arrival within grace, **7 h 45 min** worked after lunch |
| Tue 15 Dec | Approved annual leave | — | **Leave**, with the approved leave type |
| Wed 16 Dec | Weekday shift | 09:00–16:30 | **Present**, with **Late** and **Early Departure**, **6 h 30 min** worked after lunch |
| Thu 17 Dec | Approved full-day official duty | — | **Official Duty** |
| Fri 18 Dec | Weekday shift | 08:15 only | **Present** with **Awaiting Check-Out** during the shift and **Missing Check-Out** after the processing window closes |
| Sat 19 Dec | Published Saturday rest | — | **Off Day** |
| Sun 20 Dec | Weekly rest | — | **Off Day** |

On a regular working Saturday, **09:00–13:00** produces four worked hours. A configured paid public holiday produces **Holiday** under the standard policy. On a scheduled weekday with neither punch, HRMS can mark the employee **Absent** once the configured absence cutoff passes. Review the final punches before confirming the absence.

[Weekday and Saturday rules](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/companies/templates/attendance.ts#L57) · [Absence timing](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-status-classifier.ts#L117)

## 7. Review records and close the period

1. Open **Daily Attendance**. Filter by employee and date. Check the schedule source, expected times, punches, worked minutes and statuses.
2. Work through the tabs in **To Review** until nothing is waiting: corrections, schedule requests, overtime, mobile punches, **Punch Problems** and **Unlinked People**. Employees can submit a correction request from **My Requests** with the date, requested change, reason and any required evidence. HR final approval applies the correction and queues recalculation. Authorized HR staff can also adjust a daily summary.
3. Use **Daily Attendance → ⋯ → Rebuild a date range…** for affected dates when an underlying schedule or device assignment has been corrected. A rebuild for a specific employee is useful when the company-wide rebuild has skipped that employee.
4. Open **Month Close → Review and Transfer**. Create the date range, select **Start review**, and resolve the blockers. Typical blockers include incomplete summaries, missing schedules, incomplete punches, open punch problems and pending requests. Confirm genuine absences with a review note.
5. Select **Approve period**, then **Lock attendance**. Approval saves the period snapshot. Locking protects the attendance records and makes the attendance register and payroll attendance export available.
6. Select the matching open payroll period and click **Send to payroll**. The handoff sends the locked snapshot. Payroll applies the configured rules for approved inputs such as unpaid leave and approved overtime. Deductions require an applicable payroll policy and approved inputs.

[Corrections and daily operations](hrms-user-manual.html#part-3-modules/08-attendance.md::feature-correction-requests-employee) · [Attendance period screen](../src/components/dashboard/attendance-periods-view.tsx#L204) · [Payroll inputs](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/payroll/services/enrollment-readiness.service.ts#L1048)

## 8. Troubleshoot the current workflow

| What you see | Where to check |
| --- | --- |
| Sunday shows a working shift, or Saturday shows weekday hours | Check the **Week Calendar**, the published roster entries and **Assignments**. A single weekday shift assigned to a person can override the office work schedule. |
| My Schedule shows a workday while Attendance History shows Leave or Official Duty | The preview shows planned hours. Check the approved request and the daily summary for the final attendance result. |
| A scoped employee has a schedule in the preview but no daily summary | The company-wide batch can skip employees covered only by a scope assignment or published roster when they have no punches and no active default work schedule. Run a targeted rebuild for the employee and dates. |
| An employee with no schedule is missing from Daily Attendance | `NO_SHIFT_SCHEDULE` is conditional on the system expecting a schedule. Check the employee's effective dates, active work schedule or shift, and the default work schedule. Assign the applicable schedule and rebuild the affected dates. |
| The employee is Absent before the workday has finished | Check the policy’s absence cutoff and whether HRMS received a valid check-in. Review the final punches before confirming the absence. |
| A past open day changes after a rebuild | Direct assignments can be edited or deleted in place, and an open day is recalculated from the applicable configuration. Use effective-dated assignments for schedule changes and review affected dates before closing the period. |

[Batch employee selection](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-daily-summary.service.ts#L2105) · [Missing-schedule condition](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/processing/attendance-daily-summary.service.ts#L493) · [Direct assignment editing](https://github.com/filbertmsaki/hrms_backend/blob/uat/src/modules/hr/attendance/shift/shift-assignments/shift-assignments.service.ts#L213)
