export type IssueType = 'Task' | 'Bug' | 'Story' | 'Spike';
export type IssuePriority = 'Minor' | 'Normal' | 'Major' | 'Critical';
export type IssueState = 'Open' | 'InProgress' | 'ReadyForBuild' | 'Resolved' | 'Closed' | 'Impeded';
export type SprintStatus = 'Planned' | 'Active' | 'Completed';

export const ISSUE_TYPES: IssueType[] = ['Task', 'Bug', 'Story', 'Spike'];
export const ISSUE_PRIORITIES: IssuePriority[] = ['Minor', 'Normal', 'Major', 'Critical'];
export const ISSUE_STATES: IssueState[] = ['Open', 'InProgress', 'ReadyForBuild', 'Resolved', 'Closed', 'Impeded'];

export const STATE_LABELS: Record<IssueState, string> = {
  Open: 'Open',
  InProgress: 'In Progress',
  ReadyForBuild: 'Ready for Build',
  Resolved: 'Resolved',
  Closed: 'Closed',
  Impeded: 'Impeded',
};

export interface Project {
  id: number;
  key: string;
  name: string;
  description: string | null;
  memberCount: number;
  issueCount: number;
  boardId: number | null;
}

export interface Sprint {
  id: number;
  boardId: number;
  name: string;
  startDate: string;
  endDate: string;
  status: SprintStatus;
}

export interface UserSummary {
  id: number;
  username: string;
  fullName: string;
}

export interface IssueListItem {
  id: number;
  key: string;
  projectId: number;
  projectKey: string;
  number: number;
  title: string;
  type: IssueType;
  priority: IssuePriority;
  state: IssueState;
  assigneeId: number | null;
  assigneeName: string | null;
  sprintId: number | null;
  sprintName: string | null;
  estimateMinutes: number | null;
  dueDate: string | null;
  isStarred: boolean;
  updatedAt: string;
}

export interface IssueDetail extends Omit<IssueListItem, 'updatedAt'> {
  description: string | null;
  reporterId: number;
  reporterName: string;
  createdAt: string;
  updatedAt: string;
  spentMinutes: number;
}

export interface PagedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface IssueComment {
  id: number;
  authorId: number;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface IssuePayload {
  title: string;
  description: string | null;
  type: IssueType;
  priority: IssuePriority;
  assigneeId: number | null;
  sprintId: number | null;
  estimateMinutes: number | null;
  dueDate: string | null;
}
