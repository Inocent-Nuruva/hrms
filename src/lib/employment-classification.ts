export const EMPLOYEE_CATEGORIES = {
  REGULAR: "Regular Employee",
  TEMPORARY: "Temporary Employee",
  CASUAL: "Casual Employee",
  SEASONAL: "Seasonal Employee",
  INTERN: "Intern",
  GRADUATE_TRAINEE: "Graduate Trainee",
  APPRENTICE: "Apprentice",
  PROJECT_BASED: "Project-Based Employee",
  RE_EMPLOYED_RETIREE: "Re-employed Retiree",
  EXTERNALLY_FUNDED: "Externally Funded Employee",
  TENDER_BASED: "Tender-Based Employee",
  PUBLIC_WORKS: "Public Works Employee",
}

export const WORKING_ARRANGEMENTS = {
  FULL_TIME: "Full-Time",
  PART_TIME: "Part-Time",
}

export const FIXED_TERM_REASONS = {
  TEMPORARY_WORKLOAD: "Temporary Workload Increase",
  GRADUATE_TRAINING: "Graduate Training",
  SPECIFIC_PROJECT: "Specific Project",
  NON_CITIZEN_EMPLOYMENT: "Non-Citizen Employment",
  SEASONAL_WORK: "Seasonal Work",
  PUBLIC_WORKS_PROGRAMME: "Public Works Programme",
  EXTERNAL_FUNDING: "External Funding",
  POST_RETIREMENT_EMPLOYMENT: "Employment After Retirement",
  TENDER_DEPENDENT_EMPLOYMENT: "Tender-Dependent Employment",
}

export const CONTRACT_TYPES = {
  PERMANENT: "Permanent (Unspecified Period)",
  FIXED_TERM: "Fixed-Term",
  SPECIFIC_TASK: "Specific-Task",
}

export const EXTERNAL_WORKER_TYPES = {
  CONSULTANT: "Consultant",
  INDEPENDENT_CONTRACTOR: "Independent Contractor",
  OUTSOURCED_WORKER: "Outsourced Worker",
  AGENCY_WORKER: "Agency Worker",
  VOLUNTEER: "Volunteer",
  BOARD_MEMBER: "Board Member",
}

export function classificationLabel(labels: Record<string, string>, value: unknown) {
  return typeof value === "string" && Object.hasOwn(labels, value) ? labels[value] : "Not recorded"
}
