import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  Building2,
  CalendarDays,
  ExternalLink,
  MapPin,
  Maximize2,
  Pencil,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import { api, asset, type Issue } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button, Category, Status } from '../components/ui';

export function IssueDetail() {
  const { id } = useParams();
  const [issue, setIssue] = useState<Issue | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const { user } = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    if (id) {
      api
        .issue(Number(id))
        .then(setIssue)
        .catch((e) => setError(e.message));
    }
  }, [id]);

  async function vote() {
    if (!user) {
      nav('/login');
      return;
    }
    if (!issue) return;
    setBusy(true);
    try {
      const updated = await api.upvote(issue.id);
      setIssue((prev) => (prev ? { ...prev, ...updated } : updated));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not upvote');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    if (!issue) return;
    if (!window.confirm(`Delete "${issue.title}"? This action cannot be undone.`)) return;
    setBusy(true);
    try {
      await api.deleteIssue(issue.id);
      nav('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete issue');
      setBusy(false);
    }
  }

  if (!issue) {
    return <div className="detail-loading">{error || 'Opening this report…'}</div>;
  }

  const isAdmin = user?.role === 'admin';
  const isOwner = user?.id === issue.reporter_id;
  const canEdit = isAdmin || (isOwner && issue.status === 'Pending');
  const canDelete = isAdmin || isOwner;

  return (
    <section className="detail-page">
      <div className="detail-topbar">
        <Link to="/" className="back-link">
          <ArrowLeft size={16} /> Back to the board
        </Link>
        <div className="detail-top-actions">
          {isAdmin && (
            <Link to={`/admin?assign=${issue.id}`} className="btn btn-outline btn-sm-pad">
              <Building2 size={14} /> Assign Govt Org
            </Link>
          )}
          {canEdit && (
            <Link to={`/issues/${issue.id}/edit`} className="btn btn-outline btn-sm-pad">
              <Pencil size={14} /> Edit
            </Link>
          )}
          {canDelete && (
            <button type="button" className="btn btn-danger-soft btn-sm-pad" onClick={handleDelete} disabled={busy}>
              <Trash2 size={14} /> Delete
            </button>
          )}
        </div>
      </div>

      {error && <div className="form-error" style={{ marginTop: '14px' }}>{error}</div>}

      <div className="detail-grid">
        <article className="detail-main">
          <div
            className="detail-image"
            style={issue.image_url ? { backgroundImage: `url(${asset(issue.image_url)})`, cursor: 'pointer' } : {}}
            onClick={() => issue.image_url && setLightboxOpen(true)}
          >
            {!issue.image_url && (
              <div className="detail-art">
                <span />
                <span />
                <span />
              </div>
            )}
            <span className="image-caption">
              COMMUNITY REPORT <i>·</i> #{String(issue.id).padStart(4, '0')}
            </span>
            {issue.image_url && (
              <div className="detail-photo-actions" onClick={(e) => e.stopPropagation()}>
                <button type="button" className="photo-pill-btn" onClick={() => setLightboxOpen(true)}>
                  <Maximize2 size={13} /> View full photo
                </button>
                <a className="photo-pill-btn" href={asset(issue.image_url)} target="_blank" rel="noreferrer">
                  <ExternalLink size={13} /> Open tab
                </a>
              </div>
            )}
          </div>

          <div className="detail-content">
            <div className="detail-tags">
              <Category category={issue.category} />
              <Status status={issue.status} />
              <span className={`priority-pill priority-${(issue.priority || 'Medium').toLowerCase()}`}>
                {issue.priority || 'Medium'} Priority
              </span>
            </div>
            <h1>{issue.title}</h1>
            <p className="detail-description">{issue.description}</p>
            <div className="detail-facts">
              <span>
                <MapPin size={17} />
                <span>
                  <small>LOCATION</small>
                  {issue.location}
                </span>
              </span>
              <span>
                <CalendarDays size={17} />
                <span>
                  <small>REPORTED</small>
                  {new Date(issue.created_at).toLocaleDateString('en', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                  {issue.reporter_name ? ` · ${issue.reporter_name}` : ''}
                </span>
              </span>
            </div>

            {issue.assignments && issue.assignments.length > 0 && (
              <div className="detail-assignments">
                <div className="eyebrow muted-eyebrow">ASSIGNED GOVERNMENT ORGANIZATIONS</div>
                {issue.assignments.map((t) => (
                  <div key={t.id} className="assignment-card">
                    <div className="assignment-top">
                      <strong>
                        <Building2 size={14} /> {t.organization_name} ({t.organization_code})
                      </strong>
                      <span className="assignment-badge">
                        {t.task_status} · {t.progress_percent}%
                      </span>
                    </div>
                    <div className="assignment-title">{t.task_title}</div>
                    <p className="assignment-instructions">{t.instructions}</p>
                    <div className="progress-bar-bg">
                      <div className="progress-bar-fill" style={{ width: `${t.progress_percent}%` }} />
                    </div>
                    {t.resolution_notes && (
                      <div className="assignment-note">
                        <b>Update note:</b> {t.resolution_notes}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {issue.history && issue.history.length > 0 && (
              <div className="detail-history">
                <div className="eyebrow muted-eyebrow">AUDIT & TRACKING LOG</div>
                <div className="history-list">
                  {issue.history.map((h) => (
                    <div key={h.id} className="history-row">
                      <span className="history-dot" />
                      <div>
                        <div className="history-head">
                          <b>{h.actor_name}</b>
                          <span>{new Date(h.created_at).toLocaleString()}</span>
                        </div>
                        <p>{h.details}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </article>

        <aside className="detail-aside">
          <div className="vote-panel">
            <div className="eyebrow muted-eyebrow">COMMUNITY SIGNAL</div>
            <h3>
              More voices,
              <br />
              more visibility.
            </h3>
            <p>Upvote this report to let the team know it matters to your neighborhood.</p>
            <Button
              variant={issue.has_upvoted ? 'outline' : 'primary'}
              className="vote-button"
              onClick={vote}
              disabled={busy}
            >
              <ArrowUp size={18} />
              {issue.has_upvoted ? 'You upvoted' : 'Upvote this report'}
              <span>{issue.upvote_count}</span>
            </Button>
            <div className="vote-foot">
              One upvote per neighbor <span>✳</span>
            </div>
          </div>

          <div className="status-panel">
            <div className="eyebrow muted-eyebrow">FOLLOWING THROUGH</div>
            <h4>Where things stand</h4>
            <div className="timeline">
              <div className="timeline-item active">
                <i />
                <span>
                  <b>Report received</b>
                  <small>Added to the community board</small>
                </span>
              </div>
              <div className={`timeline-item ${issue.status !== 'Pending' ? 'active' : ''}`}>
                <i />
                <span>
                  <b>{issue.assigned_organization_name ? `Assigned to ${issue.assigned_organization_name}` : 'In progress'}</b>
                  <small>A government organization is working on it</small>
                </span>
              </div>
              <div className={`timeline-item ${issue.status === 'Resolved' ? 'active' : ''}`}>
                <i />
                <span>
                  <b>Resolved</b>
                  <small>Back to better</small>
                </span>
              </div>
            </div>
          </div>

          <div className="share-note">
            <Share2 size={16} />
            <span>Good neighbors pass it on.</span>
          </div>
        </aside>
      </div>

      {lightboxOpen && issue.image_url && (
        <div className="civic-modal-backdrop" onClick={() => setLightboxOpen(false)}>
          <div className="civic-lightbox" onClick={(e) => e.stopPropagation()}>
            <button className="lightbox-close" onClick={() => setLightboxOpen(false)} aria-label="Close photo">
              <X size={20} />
            </button>
            <img src={asset(issue.image_url)} alt={issue.title} />
            <div className="lightbox-caption">
              <span>{issue.title}</span>
              <a href={asset(issue.image_url)} target="_blank" rel="noreferrer">
                Open original <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
