import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  Building2,
  ClipboardList,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  api,
  asset,
  type GovernmentOrganization,
  type Issue,
  type TaskAssignment,
  type User,
} from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button, Category, Status } from '../components/ui';

type AdminTab = 'issues' | 'tasks' | 'orgs' | 'officers';

const SPECIALTIES = ['Roads', 'Sanitation', 'Water Supply', 'Electricity', 'Public Safety', 'Other'];
const TASK_STATUSES = ['Assigned', 'Accepted', 'In Progress', 'Completed', 'Blocked'];

export function Admin() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<AdminTab>('issues');

  const [items, setItems] = useState<Issue[]>([]);
  const [orgs, setOrgs] = useState<GovernmentOrganization[]>([]);
  const [tasks, setTasks] = useState<TaskAssignment[]>([]);
  const [officers, setOfficers] = useState<User[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('All statuses');
  const [loading, setLoading] = useState(true);

  // Lightbox for viewing uploaded photo directly from Admin table
  const [photoPreview, setPhotoPreview] = useState<Issue | null>(null);

  // Assign Task modal state
  const [assignIssue, setAssignIssue] = useState<Issue | null>(null);
  const [assignForm, setAssignForm] = useState({
    organization_id: '',
    task_title: '',
    instructions: '',
    due_date: '',
  });

  // Update Task modal state
  const [editTask, setEditTask] = useState<TaskAssignment | null>(null);
  const [taskForm, setTaskForm] = useState({
    organization_id: '',
    task_title: '',
    instructions: '',
    task_status: 'Assigned',
    progress_percent: 10,
    due_date: '',
    resolution_notes: '',
  });

  // Organization modal state
  const [orgModalOpen, setOrgModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<GovernmentOrganization | null>(null);
  const [orgForm, setOrgForm] = useState({
    name: '',
    code: '',
    category_specialty: 'Roads',
    contact_email: '',
    contact_phone: '',
    head_officer: '',
    zone: '',
    active: true,
  });

  // Officer modal state
  const [officerModalOpen, setOfficerModalOpen] = useState(false);
  const [officerForm, setOfficerForm] = useState({
    name: '',
    email: '',
    password: '',
    department_title: '',
  });

  const [saving, setSaving] = useState(false);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };

  async function refresh() {
    setLoading(true);
    setError('');
    try {
      const [issuesRes, orgsRes, tasksRes, officersRes] = await Promise.all([
        api.issues(filter === 'All statuses' ? '' : `?status=${encodeURIComponent(filter)}`),
        api.organizations(false),
        api.assignments(),
        api.adminUsers(),
      ]);
      setItems(issuesRes.items);
      setOrgs(orgsRes);
      setTasks(tasksRes);
      setOfficers(officersRes);

      const assignId = searchParams.get('assign');
      if (assignId) {
        const target = issuesRes.items.find((i) => i.id === Number(assignId));
        if (target) {
          openAssignModal(target, orgsRes);
          setSearchParams({}, { replace: true });
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load authority desk');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [filter]);

  function openAssignModal(issue: Issue, orgList = orgs) {
    const activeOrgs = orgList.filter((o) => o.active);
    const matched = activeOrgs.find((o) => o.category_specialty === issue.category) || activeOrgs[0];
    setAssignIssue(issue);
    setAssignForm({
      organization_id: matched ? String(matched.id) : '',
      task_title: `Resolve: ${issue.title}`,
      instructions: `Inspect ${issue.location} and resolve issue #${issue.id}.`,
      due_date: '',
    });
  }

  async function handleAssignSubmit(e: FormEvent) {
    e.preventDefault();
    if (!assignIssue) return;
    setSaving(true);
    setError('');
    try {
      await api.createAssignment({
        issue_id: assignIssue.id,
        organization_id: Number(assignForm.organization_id),
        task_title: assignForm.task_title,
        instructions: assignForm.instructions,
        due_date: assignForm.due_date || null,
      });
      setAssignIssue(null);
      flash('Task assigned to government organization.');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign task');
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(id: number, status: string) {
    try {
      const updated = await api.updateStatus(id, status);
      setItems((prev) => prev.map((i) => (i.id === id ? updated : i)));
      flash(`Status updated to ${status}.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update status');
    }
  }

  async function deleteIssue(issue: Issue) {
    if (!window.confirm(`Delete "${issue.title}"?`)) return;
    try {
      await api.deleteIssue(issue.id);
      flash('Issue deleted.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete issue');
    }
  }

  function openTaskEdit(t: TaskAssignment) {
    setEditTask(t);
    setTaskForm({
      organization_id: String(t.organization_id),
      task_title: t.task_title,
      instructions: t.instructions,
      task_status: t.task_status,
      progress_percent: t.progress_percent,
      due_date: t.due_date ? String(t.due_date).slice(0, 10) : '',
      resolution_notes: t.resolution_notes || '',
    });
  }

  async function handleTaskUpdate(e: FormEvent) {
    e.preventDefault();
    if (!editTask) return;
    setSaving(true);
    setError('');
    try {
      await api.updateAssignment(editTask.id, {
        organization_id: Number(taskForm.organization_id),
        task_title: taskForm.task_title,
        instructions: taskForm.instructions,
        task_status: taskForm.task_status,
        progress_percent: Number(taskForm.progress_percent),
        due_date: taskForm.due_date || null,
        resolution_notes: taskForm.resolution_notes || null,
      });
      setEditTask(null);
      flash('Task progress updated.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update task');
    } finally {
      setSaving(false);
    }
  }

  async function deleteTask(t: TaskAssignment) {
    if (!window.confirm(`Remove task "${t.task_title}"?`)) return;
    try {
      await api.deleteAssignment(t.id);
      flash('Task removed.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove task');
    }
  }

  function openOrgCreate() {
    setEditingOrg(null);
    setOrgForm({
      name: '',
      code: '',
      category_specialty: 'Roads',
      contact_email: '',
      contact_phone: '',
      head_officer: '',
      zone: '',
      active: true,
    });
    setOrgModalOpen(true);
  }

  function openOrgEdit(org: GovernmentOrganization) {
    setEditingOrg(org);
    setOrgForm({
      name: org.name,
      code: org.code,
      category_specialty: org.category_specialty,
      contact_email: org.contact_email,
      contact_phone: org.contact_phone,
      head_officer: org.head_officer,
      zone: org.zone,
      active: org.active,
    });
    setOrgModalOpen(true);
  }

  async function handleOrgSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (editingOrg) {
        await api.updateOrganization(editingOrg.id, orgForm);
        flash('Organization updated.');
      } else {
        await api.createOrganization(orgForm);
        flash('Organization created.');
      }
      setOrgModalOpen(false);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save organization');
    } finally {
      setSaving(false);
    }
  }

  async function deleteOrg(org: GovernmentOrganization) {
    if (!window.confirm(`Delete organization "${org.name}"?`)) return;
    try {
      await api.deleteOrganization(org.id);
      flash('Organization deleted.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete organization');
    }
  }

  async function handleOfficerCreate(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await api.createAdminUser(officerForm);
      setOfficerForm({ name: '', email: '', password: '', department_title: '' });
      setOfficerModalOpen(false);
      flash('Authority officer provisioned.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not provision authority officer');
    } finally {
      setSaving(false);
    }
  }

  async function deleteOfficer(acc: User) {
    if (!window.confirm(`Remove Authority account "${acc.name}"?`)) return;
    try {
      await api.deleteAdminUser(acc.id);
      flash('Authority account removed.');
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove authority account');
    }
  }

  return (
    <section className="admin-page">
      <div className="admin-heading">
        <div>
          <div className="eyebrow muted-eyebrow">
            <ShieldCheck size={14} /> CIVICFIX AUTHORITY COMMAND
          </div>
          <h1>
            Issue & agency resolution desk<span>.</span>
          </h1>
          <p>Inspect uploaded photos, assign tasks to responsible government organizations, and track progress.</p>
        </div>
        <div className="admin-count">
          <span>{items.length.toString().padStart(2, '0')}</span> reports
        </div>
      </div>

      <div className="admin-subtabs">
        <button className={`admin-subtab ${tab === 'issues' ? 'active' : ''}`} onClick={() => setTab('issues')}>
          <MapPin size={14} /> Civic Issues ({items.length})
        </button>
        <button className={`admin-subtab ${tab === 'tasks' ? 'active' : ''}`} onClick={() => setTab('tasks')}>
          <ClipboardList size={14} /> Task Tracker ({tasks.length})
        </button>
        <button className={`admin-subtab ${tab === 'orgs' ? 'active' : ''}`} onClick={() => setTab('orgs')}>
          <Building2 size={14} /> Govt Organizations ({orgs.length})
        </button>
        <button className={`admin-subtab ${tab === 'officers' ? 'active' : ''}`} onClick={() => setTab('officers')}>
          <Users size={14} /> Authority Officers ({officers.length})
        </button>
      </div>

      {notice && <div className="admin-notice-ok">{notice}</div>}
      {error && <div className="form-error" style={{ marginTop: '12px' }}>{error}</div>}

      {tab === 'issues' && (
        <>
          <div className="admin-toolbar">
            <div>
              <h2>All reported issues</h2>
              <span>Click any photo thumbnail to inspect it full-size, or assign a Government Organization.</span>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <Link to="/report" className="btn btn-primary btn-sm-pad">
                <Plus size={14} /> Report Issue
              </Link>
              <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option>All statuses</option>
                <option>Pending</option>
                <option>In Progress</option>
                <option>Resolved</option>
              </select>
            </div>
          </div>

          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ISSUE & PHOTO</th>
                  <th>CATEGORY</th>
                  <th>ASSIGNED ORG</th>
                  <th>UPVOTES</th>
                  <th>STATUS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6}>Loading community reports…</td>
                  </tr>
                ) : (
                  items.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <div className="admin-issue">
                          <button
                            type="button"
                            className="admin-thumb"
                            style={i.image_url ? { backgroundImage: `url(${asset(i.image_url)})`, cursor: 'pointer', border: 0 } : { border: 0 }}
                            title={i.image_url ? 'Click to inspect uploaded photo' : 'No photo uploaded'}
                            onClick={() => i.image_url && setPhotoPreview(i)}
                          >
                            {!i.image_url && <MapPin size={15} />}
                          </button>
                          <span>
                            <Link to={`/issues/${i.id}`}>
                              <b>{i.title}</b>
                            </Link>
                            <small>
                              {i.location} · {i.priority || 'Medium'}
                            </small>
                          </span>
                        </div>
                      </td>
                      <td>
                        <Category category={i.category} />
                      </td>
                      <td>
                        {i.assigned_organization_name ? (
                          <div>
                            <b style={{ color: '#286548' }}>{i.assigned_organization_name}</b>
                            <div style={{ fontSize: '9px' }}>
                              {i.latest_task_status} · {i.latest_progress_percent ?? 0}%
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#a66b28', fontWeight: 600 }}>Unassigned</span>
                        )}
                      </td>
                      <td className="admin-votes">↑ {i.upvote_count}</td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <Status status={i.status} />
                          <select
                            aria-label={`Update status for ${i.title}`}
                            value={i.status}
                            onChange={(e) => changeStatus(i.id, e.target.value)}
                          >
                            <option>Pending</option>
                            <option>In Progress</option>
                            <option>Resolved</option>
                          </select>
                        </div>
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm-pad"
                            onClick={() => openAssignModal(i)}
                          >
                            Assign Org
                          </button>
                          <Link to={`/issues/${i.id}/edit`} className="btn btn-outline btn-sm-pad" title="Edit issue">
                            <Pencil size={13} />
                          </Link>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm-pad"
                            onClick={() => deleteIssue(i)}
                            title="Delete issue"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {!loading && !items.length && <div className="admin-empty">No reports in this view.</div>}
          </div>
        </>
      )}

      {tab === 'tasks' && (
        <>
          <div className="admin-toolbar">
            <div>
              <h2>Assigned government organization tasks</h2>
              <span>Update task status and progress % — marking a task Completed automatically resolves the issue.</span>
            </div>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ISSUE</th>
                  <th>ORGANIZATION</th>
                  <th>WORK ORDER</th>
                  <th>PROGRESS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {tasks.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="admin-empty">
                      No tasks assigned yet. Open the Civic Issues tab and click "Assign Org" on any issue.
                    </td>
                  </tr>
                ) : (
                  tasks.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <Link to={`/issues/${t.issue_id}`}>
                          <b>{t.issue_title}</b>
                        </Link>
                        <div style={{ fontSize: '9px' }}>{t.issue_location}</div>
                      </td>
                      <td>
                        <b style={{ color: '#286548' }}>{t.organization_name}</b>
                        <div style={{ fontSize: '9px' }}>Code: {t.organization_code}</div>
                      </td>
                      <td style={{ whiteSpace: 'normal', maxWidth: '250px' }}>
                        <b>{t.task_title}</b>
                        <div style={{ fontSize: '9px', marginTop: '2px' }}>{t.instructions}</div>
                        {t.resolution_notes && (
                          <div style={{ fontSize: '9px', color: '#286548', marginTop: '3px' }}>
                            Note: {t.resolution_notes}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, marginBottom: '4px' }}>
                          {t.task_status} · {t.progress_percent}%
                        </div>
                        <div className="progress-bar-bg" style={{ width: '130px' }}>
                          <div className="progress-bar-fill" style={{ width: `${t.progress_percent}%` }} />
                        </div>
                      </td>
                      <td>
                        <div className="admin-row-actions">
                          <button type="button" className="btn btn-outline btn-sm-pad" onClick={() => openTaskEdit(t)}>
                            Update
                          </button>
                          <button type="button" className="btn btn-danger-soft btn-sm-pad" onClick={() => deleteTask(t)}>
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'orgs' && (
        <>
          <div className="admin-toolbar">
            <div>
              <h2>Government organizations directory</h2>
              <span>Add, update, or remove agencies responsible for civic repairs.</span>
            </div>
            <button type="button" className="btn btn-primary btn-sm-pad" onClick={openOrgCreate}>
              <Plus size={14} /> Add Organization
            </button>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ORGANIZATION</th>
                  <th>SPECIALTY</th>
                  <th>HEAD OFFICER & ZONE</th>
                  <th>CONTACT</th>
                  <th>TASKS</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <b>{o.name}</b>
                      <div style={{ fontSize: '9px' }}>
                        {o.code} · {o.active ? 'Active' : 'Inactive'}
                      </div>
                    </td>
                    <td>{o.category_specialty}</td>
                    <td>
                      <div>{o.head_officer}</div>
                      <div style={{ fontSize: '9px' }}>{o.zone}</div>
                    </td>
                    <td>
                      <div>{o.contact_email}</div>
                      <div style={{ fontSize: '9px' }}>{o.contact_phone}</div>
                    </td>
                    <td>
                      {o.active_tasks_count ?? 0} active / {o.total_tasks_count ?? 0} total
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button type="button" className="btn btn-outline btn-sm-pad" onClick={() => openOrgEdit(o)}>
                          Edit
                        </button>
                        <button type="button" className="btn btn-danger-soft btn-sm-pad" onClick={() => deleteOrg(o)}>
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'officers' && (
        <>
          <div className="admin-toolbar">
            <div>
              <h2>Authority officers</h2>
              <span>Only existing Authority officers can provision new Authority accounts.</span>
            </div>
            <button type="button" className="btn btn-primary btn-sm-pad" onClick={() => setOfficerModalOpen(true)}>
              <Plus size={14} /> Add Authority Officer
            </button>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>NAME</th>
                  <th>EMAIL</th>
                  <th>DEPARTMENT / OFFICE</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {officers.map((acc) => (
                  <tr key={acc.id}>
                    <td>
                      <b>{acc.name}</b> {acc.id === user?.id && <span className="optional">YOU</span>}
                    </td>
                    <td>{acc.email}</td>
                    <td>{acc.department_title || 'Municipal Authority'}</td>
                    <td>
                      {acc.id !== user?.id ? (
                        <button
                          type="button"
                          className="btn btn-danger-soft btn-sm-pad"
                          onClick={() => deleteOfficer(acc)}
                        >
                          Remove
                        </button>
                      ) : (
                        <span>Active session</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className="admin-note">
        <ShieldCheck size={16} /> All changes are stored in PostgreSQL and visible on the community board immediately.
        <Link to="/">
          View the board <ArrowUpRight size={14} />
        </Link>
      </div>

      {/* Photo Lightbox for Authority */}
      {photoPreview && photoPreview.image_url && (
        <div className="civic-modal-backdrop" onClick={() => setPhotoPreview(null)}>
          <div className="civic-lightbox" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setPhotoPreview(null)}>
              <X size={20} />
            </button>
            <img src={asset(photoPreview.image_url)} alt={photoPreview.title} />
            <div className="lightbox-caption">
              <span>
                #{photoPreview.id} · {photoPreview.title} ({photoPreview.location})
              </span>
              <a href={asset(photoPreview.image_url)} target="_blank" rel="noreferrer">
                Open full image <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Assign Org Modal */}
      {assignIssue && (
        <div className="civic-modal-backdrop" onClick={() => setAssignIssue(null)}>
          <div className="civic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="civic-modal-head">
              <h3>Assign Government Organization</h3>
              <button type="button" onClick={() => setAssignIssue(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit} className="civic-modal-body">
              <div className="modal-issue-summary">
                <b>{assignIssue.title}</b>
                <span>
                  {assignIssue.location} · {assignIssue.category}
                </span>
              </div>
              {assignIssue.image_url && (
                <img
                  src={asset(assignIssue.image_url)}
                  alt={assignIssue.title}
                  style={{ width: '100%', maxHeight: '160px', objectFit: 'cover', borderRadius: '8px' }}
                />
              )}
              <label>
                Responsible Government Organization *
                <select
                  required
                  value={assignForm.organization_id}
                  onChange={(e) => setAssignForm((p) => ({ ...p, organization_id: e.target.value }))}
                >
                  <option value="" disabled>
                    Select organization…
                  </option>
                  {orgs
                    .filter((o) => o.active)
                    .map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} ({o.code}) — {o.zone}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Work Order / Task Title *
                <input
                  required
                  value={assignForm.task_title}
                  onChange={(e) => setAssignForm((p) => ({ ...p, task_title: e.target.value }))}
                />
              </label>
              <label>
                Target Due Date
                <input
                  type="date"
                  value={assignForm.due_date}
                  onChange={(e) => setAssignForm((p) => ({ ...p, due_date: e.target.value }))}
                />
              </label>
              <label>
                Official Instructions *
                <textarea
                  required
                  rows={3}
                  value={assignForm.instructions}
                  onChange={(e) => setAssignForm((p) => ({ ...p, instructions: e.target.value }))}
                />
              </label>
              <div className="civic-modal-foot">
                <Button type="button" variant="outline" onClick={() => setAssignIssue(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving || !assignForm.organization_id}>
                  {saving ? 'Assigning…' : 'Dispatch Work Order'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Update Task Modal */}
      {editTask && (
        <div className="civic-modal-backdrop" onClick={() => setEditTask(null)}>
          <div className="civic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="civic-modal-head">
              <h3>Update Task Progress</h3>
              <button type="button" onClick={() => setEditTask(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleTaskUpdate} className="civic-modal-body">
              <label>
                Government Organization
                <select
                  value={taskForm.organization_id}
                  onChange={(e) => setTaskForm((p) => ({ ...p, organization_id: e.target.value }))}
                >
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Task Title
                <input
                  required
                  value={taskForm.task_title}
                  onChange={(e) => setTaskForm((p) => ({ ...p, task_title: e.target.value }))}
                />
              </label>
              <div className="two-col-fields">
                <label>
                  Task Status
                  <select
                    value={taskForm.task_status}
                    onChange={(e) => {
                      const next = e.target.value;
                      setTaskForm((p) => ({
                        ...p,
                        task_status: next,
                        progress_percent: next === 'Completed' ? 100 : p.progress_percent,
                      }));
                    }}
                  >
                    {TASK_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Due Date
                  <input
                    type="date"
                    value={taskForm.due_date}
                    onChange={(e) => setTaskForm((p) => ({ ...p, due_date: e.target.value }))}
                  />
                </label>
              </div>
              <label>
                Progress: {taskForm.progress_percent}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={taskForm.progress_percent}
                  onChange={(e) => setTaskForm((p) => ({ ...p, progress_percent: Number(e.target.value) }))}
                />
              </label>
              <label>
                Instructions
                <textarea
                  required
                  rows={2}
                  value={taskForm.instructions}
                  onChange={(e) => setTaskForm((p) => ({ ...p, instructions: e.target.value }))}
                />
              </label>
              <label>
                Resolution / Inspection Notes
                <textarea
                  rows={2}
                  value={taskForm.resolution_notes}
                  onChange={(e) => setTaskForm((p) => ({ ...p, resolution_notes: e.target.value }))}
                  placeholder="Field update or resolution confirmation…"
                />
              </label>
              <div className="civic-modal-foot">
                <Button type="button" variant="outline" onClick={() => setEditTask(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : 'Save Update'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Organization Modal */}
      {orgModalOpen && (
        <div className="civic-modal-backdrop" onClick={() => setOrgModalOpen(false)}>
          <div className="civic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="civic-modal-head">
              <h3>{editingOrg ? 'Edit Government Organization' : 'Add Government Organization'}</h3>
              <button type="button" onClick={() => setOrgModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleOrgSubmit} className="civic-modal-body">
              <label>
                Organization Name *
                <input
                  required
                  value={orgForm.name}
                  onChange={(e) => setOrgForm((p) => ({ ...p, name: e.target.value }))}
                />
              </label>
              <div className="two-col-fields">
                <label>
                  Short Code *
                  <input
                    required
                    value={orgForm.code}
                    onChange={(e) => setOrgForm((p) => ({ ...p, code: e.target.value }))}
                  />
                </label>
                <label>
                  Specialty *
                  <select
                    value={orgForm.category_specialty}
                    onChange={(e) => setOrgForm((p) => ({ ...p, category_specialty: e.target.value }))}
                  >
                    {SPECIALTIES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="two-col-fields">
                <label>
                  Head Officer *
                  <input
                    required
                    value={orgForm.head_officer}
                    onChange={(e) => setOrgForm((p) => ({ ...p, head_officer: e.target.value }))}
                  />
                </label>
                <label>
                  Service Zone *
                  <input
                    required
                    value={orgForm.zone}
                    onChange={(e) => setOrgForm((p) => ({ ...p, zone: e.target.value }))}
                  />
                </label>
              </div>
              <div className="two-col-fields">
                <label>
                  Contact Email *
                  <input
                    type="email"
                    required
                    value={orgForm.contact_email}
                    onChange={(e) => setOrgForm((p) => ({ ...p, contact_email: e.target.value }))}
                  />
                </label>
                <label>
                  Contact Phone *
                  <input
                    required
                    value={orgForm.contact_phone}
                    onChange={(e) => setOrgForm((p) => ({ ...p, contact_phone: e.target.value }))}
                  />
                </label>
              </div>
              <label style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={orgForm.active}
                  onChange={(e) => setOrgForm((p) => ({ ...p, active: e.target.checked }))}
                />
                Active for task assignments
              </label>
              <div className="civic-modal-foot">
                <Button type="button" variant="outline" onClick={() => setOrgModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving…' : editingOrg ? 'Save Changes' : 'Create Organization'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Authority Officer Modal */}
      {officerModalOpen && (
        <div className="civic-modal-backdrop" onClick={() => setOfficerModalOpen(false)}>
          <div className="civic-modal" onClick={(e) => e.stopPropagation()}>
            <div className="civic-modal-head">
              <h3>Provision Authority Officer</h3>
              <button type="button" onClick={() => setOfficerModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleOfficerCreate} className="civic-modal-body">
              <label>
                Full Name *
                <input
                  required
                  minLength={2}
                  value={officerForm.name}
                  onChange={(e) => setOfficerForm((p) => ({ ...p, name: e.target.value }))}
                />
              </label>
              <label>
                Department / Office *
                <input
                  required
                  value={officerForm.department_title}
                  onChange={(e) => setOfficerForm((p) => ({ ...p, department_title: e.target.value }))}
                  placeholder="e.g. Ward 4 Zonal Authority"
                />
              </label>
              <label>
                Email Address *
                <input
                  type="email"
                  required
                  value={officerForm.email}
                  onChange={(e) => setOfficerForm((p) => ({ ...p, email: e.target.value }))}
                />
              </label>
              <label>
                Initial Password *
                <input
                  type="password"
                  required
                  minLength={8}
                  value={officerForm.password}
                  onChange={(e) => setOfficerForm((p) => ({ ...p, password: e.target.value }))}
                />
              </label>
              <div className="civic-modal-foot">
                <Button type="button" variant="outline" onClick={() => setOfficerModalOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? 'Creating…' : 'Provision Account'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
