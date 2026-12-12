const API = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

export type TaskAssignment = {
  id: number;
  issue_id: number;
  organization_id: number;
  organization_name: string;
  organization_code: string;
  assigned_by_id: number;
  assigned_by_name?: string;
  task_title: string;
  instructions: string;
  task_status: string;
  progress_percent: number;
  due_date: string | null;
  resolution_notes: string | null;
  assigned_at: string;
  updated_at: string;
  completed_at: string | null;
  issue_title?: string;
  issue_location?: string;
  issue_status?: string;
  issue_image_url?: string | null;
};

export type IssueHistoryItem = {
  id: number;
  issue_id: number;
  actor_name: string;
  actor_role: string;
  action: string;
  details: string;
  created_at: string;
};

export type GovernmentOrganization = {
  id: number;
  name: string;
  code: string;
  category_specialty: string;
  contact_email: string;
  contact_phone: string;
  head_officer: string;
  zone: string;
  active: boolean;
  active_tasks_count?: number;
  total_tasks_count?: number;
  created_at: string;
};

export type Issue = {
  id: number;
  title: string;
  description: string;
  category: string;
  location: string;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  status: string;
  priority: string;
  reporter_id: number;
  reporter_name?: string;
  created_at: string;
  updated_at?: string;
  upvote_count: number;
  has_upvoted: boolean;
  assigned_organization_name?: string | null;
  latest_task_status?: string | null;
  latest_progress_percent?: number | null;
  assignments?: TaskAssignment[];
  history?: IssueHistoryItem[];
};

export type User = {
  id: number;
  name: string;
  email: string;
  role: string;
  department_title?: string | null;
};

type TokenResponse = {
  access_token: string;
  token_type: string;
  user: User;
};

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!API) throw new Error('Set VITE_API_URL in frontend/.env to connect the CivicFix API.');
  const token = localStorage.getItem('token');
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...options, headers });
  } catch {
    throw new Error("Couldn't load reports. Check your connection or try again.");
  }
  if (res.status === 204) {
    return undefined as T;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Request failed (${res.status})`);
  }
  return res.json();
}

export const api = {
  setupStatus: () => request<{ authority_exists: boolean }>('/auth/setup-status'),
  signup: (body: { name: string; email: string; password: string }) =>
    request<TokenResponse>('/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  setupAuthority: (body: {
    name: string;
    email: string;
    password: string;
    department_title: string;
    setup_key: string;
  }) => request<TokenResponse>('/auth/setup-authority', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    request<TokenResponse>('/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request<User>('/auth/me'),

  adminUsers: () => request<User[]>('/admin/users'),
  createAdminUser: (body: { name: string; email: string; password: string; department_title: string }) =>
    request<User>('/admin/users', { method: 'POST', body: JSON.stringify(body) }),
  deleteAdminUser: (id: number) => request<void>(`/admin/users/${id}`, { method: 'DELETE' }),

  issues: (params = '') => request<{ items: Issue[]; total: number }>(`/issues${params}`),
  issue: (id: number) => request<Issue>(`/issues/${id}`),
  createIssue: (body: FormData) => request<Issue>('/issues', { method: 'POST', body }),
  updateIssue: (id: number, body: FormData) => request<Issue>(`/issues/${id}`, { method: 'PUT', body }),
  deleteIssue: (id: number) => request<void>(`/issues/${id}`, { method: 'DELETE' }),
  upvote: (id: number) => request<Issue>(`/issues/${id}/upvote`, { method: 'POST' }),
  updateStatus: (id: number, status: string, note?: string) =>
    request<Issue>(`/admin/issues/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status, note }) }),

  organizations: (activeOnly = false) =>
    request<GovernmentOrganization[]>(`/organizations?activeOnly=${activeOnly}`),
  createOrganization: (body: Omit<GovernmentOrganization, 'id' | 'created_at' | 'active_tasks_count' | 'total_tasks_count'>) =>
    request<GovernmentOrganization>('/organizations', { method: 'POST', body: JSON.stringify(body) }),
  updateOrganization: (
    id: number,
    body: Omit<GovernmentOrganization, 'id' | 'created_at' | 'active_tasks_count' | 'total_tasks_count'>
  ) => request<GovernmentOrganization>(`/organizations/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteOrganization: (id: number) => request<void>(`/organizations/${id}`, { method: 'DELETE' }),

  assignments: (params = '') => request<TaskAssignment[]>(`/assignments${params}`),
  createAssignment: (body: {
    issue_id: number;
    organization_id: number;
    task_title: string;
    instructions: string;
    due_date?: string | null;
  }) => request<TaskAssignment>('/assignments', { method: 'POST', body: JSON.stringify(body) }),
  updateAssignment: (
    id: number,
    body: {
      organization_id: number;
      task_title: string;
      instructions: string;
      task_status: string;
      progress_percent: number;
      due_date?: string | null;
      resolution_notes?: string | null;
    }
  ) => request<TaskAssignment>(`/assignments/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteAssignment: (id: number) => request<void>(`/assignments/${id}`, { method: 'DELETE' }),
};

export const asset = (path: string | null) => {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('blob:')) return path;
  return `${API}${path}`;
};
