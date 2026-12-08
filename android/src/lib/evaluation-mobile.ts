export type SelfAssessment = {
  achievements: string;
  challenges: string;
  observations: string;
  developmentNeeds: string;
  futureGoals: string;
  comments: string;
  competencyRatings: Record<string, number>;
};

export type Evaluation = {
  id: number;
  cycleId: number;
  employeeId: number;
  managerEmployeeId: number;
  scorecardId: number;
  status: string;
  rowVersion: number;
  selfData: Partial<SelfAssessment> | null;
  managerData: Record<string, unknown> | null;
  hrComment: string | null;
  finalSnapshot: Record<string, unknown> | null;
  ackStatus: string | null;
  ackComment: string | null;
  deadlineInfo?: { stage: string | null; dueDate: string | null; overdue: boolean; mode: 'soft' | 'hard' };
  cycle?: {
    name: string;
    selfDeadline: string | null;
    managerDeadline: string | null;
    hrDeadline: string | null;
    ackDeadline: string | null;
    deadlinePolicy: { mode: 'soft' | 'hard' };
  };
  templateVersion?: { config: { competencies: Array<{ code: string; name: string; description?: string }>; scale: Array<{ value: number; label: string; description?: string }>; requireHrReview: boolean } };
  scorecard?: { overallScore: string | null; completenessPercent: string; rating: string | null; entries: Array<{ kpiName: string; target: unknown; actual: unknown; achievement: string | null; weightedScore: string | null; status: string; required: boolean }> };
  history?: Array<{ id: number; action: string; actorId: number; createdAt: string; details: Record<string, unknown> }>;
};

export const selfFields = [
  ['achievements', 'Key achievements'], ['challenges', 'Challenges'], ['observations', 'Observations'],
  ['developmentNeeds', 'Development needs'], ['futureGoals', 'Future goals'], ['comments', 'Overall comments'],
] as const;

export const blankSelf = (): SelfAssessment => ({ achievements: '', challenges: '', observations: '', developmentNeeds: '', futureGoals: '', comments: '', competencyRatings: {} });

export function selfAssessment(data: Partial<SelfAssessment> | null | undefined): SelfAssessment {
  return { ...blankSelf(), ...(data ?? {}), competencyRatings: { ...(data?.competencyRatings ?? {}) } };
}

export const evaluationStatus = (status?: string) => status ? status.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()) : '—';

export const evaluationResponse = (row: Evaluation) => row.ackStatus === 'acknowledged' ? 'Confirmed' : row.ackStatus === 'disputed' ? 'Raised a concern' : 'No response yet';

export function displayEvaluationValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
