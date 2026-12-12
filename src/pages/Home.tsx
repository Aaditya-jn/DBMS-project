import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  ClipboardList,
  Construction,
  MapPin,
  Plus,
  Search,
  ThumbsUp,
  Wrench,
} from 'lucide-react';
import { api, type Issue } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button, IssueCard, Skeleton } from '../components/ui';
import { IndiaIssueMap } from '../components/ui/3d-india-map';

const categories = ['All issues', 'Roads', 'Sanitation', 'Water Supply', 'Electricity', 'Public Safety', 'Other'];

export function Home() {
  const [items, setItems] = useState<Issue[]>([]);
  const [category, setCategory] = useState('All issues');
  const [status, setStatus] = useState('All statuses');
  const [sort, setSort] = useState('newest');
  const [mineOnly, setMineOnly] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const { user } = useAuth();

  useEffect(() => {
    setLoading(true);
    setError('');
    const p = new URLSearchParams();
    if (category !== 'All issues') p.set('category', category);
    if (status !== 'All statuses') p.set('status', status);
    if (sort !== 'newest') p.set('sort', sort);
    if (mineOnly && user) p.set('mine', 'true');
    if (search.trim()) p.set('search', search.trim());
    api
      .issues(`?${p}`)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [category, status, sort, mineOnly, search, user, reloadTick]);

  const reportPath = user ? '/report' : '/signup';

  return (
    <>
      <section className="hero civic-hero">
        <div className="hero-inner">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-pip" />
              LOCAL ISSUES. REAL FOLLOW-THROUGH.
            </div>
            <h1>
              See a problem?
              <br />
              Let’s <em>get it fixed.</em>
            </h1>
            <p className="hero-sub">
              Report potholes, overflowing bins, broken lights, and more. Make the issue visible, build support, and follow it through to resolved.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary hero-btn" to={reportPath}>
                <Wrench size={16} />
                Report a problem
                <ArrowUpRight className="hero-arrow" size={16} />
              </Link>
              <a className="browse-link" href="#issues">
                See local reports <ArrowDown size={15} />
              </a>
            </div>
            <div className="hero-proof">
              <span className="proof-check">
                <Check size={15} />
              </span>
              <p>
                <strong>Your report stays visible.</strong>
                <br />
                See every agency assignment and update through resolution.
              </p>
            </div>
          </div>

          <div className="hero-visual repair-visual" aria-label="A neighborhood road issue being tracked to resolution">
            <div className="visual-wash" />
            <div className="visual-grid" />
            <div className="street-scene">
              <div className="street-sidewalk sidewalk-back" />
              <div className="street-road" />
              <div className="street-centerline" />
              <div className="road-pothole">
                <span />
              </div>
              <div className="street-sidewalk sidewalk-front" />
              <div className="road-cone cone-a" />
              <div className="road-cone cone-b" />
              <div className="street-tree tree-a">
                <i />
                <b />
              </div>
              <div className="street-tree tree-b">
                <i />
                <b />
              </div>
              <div className="street-shadow" />
            </div>
            <motion.div
              className="repair-card report-card"
              animate={{ y: [0, -5, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
            >
              <div className="repair-card-icon">
                <Construction size={19} />
              </div>
              <div>
                <span className="repair-label">NEW REPORT</span>
                <b>Pothole on Cedar Ave</b>
                <small>
                  <MapPin size={11} /> Cedar Ave, Ward 4
                </small>
              </div>
              <span className="repair-status status-pending">
                <i />
                Pending
              </span>
            </motion.div>
            <motion.div
              className="repair-card progress-card"
              animate={{ y: [0, 5, 0] }}
              transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut' }}
            >
              <span className="progress-icon">
                <Check size={17} />
              </span>
              <div className="progress-copy">
                <span className="repair-label">RESOLUTION TRACKER</span>
                <b>Assigned to PWD</b>
                <div className="progress-steps">
                  <span className="step-done" />
                  <span className="step-current" />
                  <span />
                </div>
                <small>
                  In Progress <span>·</span> update posted today
                </small>
              </div>
              <ArrowRight size={15} className="progress-arrow" />
            </motion.div>
            <div className="visual-caption">
              <span className="caption-pip" />
              FROM REPORTED TO RESOLVED
            </div>
          </div>
        </div>
      </section>

      <section className="solution-strip" aria-label="How CivicFix works">
        <div className="solution-step">
          <span className="solution-icon">
            <ClipboardList size={18} />
          </span>
          <div>
            <b>
              <i>01</i> Report it
            </b>
            <small>Add the location, details, and upload a photo.</small>
          </div>
        </div>
        <ArrowRight className="solution-arrow" size={17} />
        <div className="solution-step">
          <span className="solution-icon">
            <ThumbsUp size={18} />
          </span>
          <div>
            <b>
              <i>02</i> Build support
            </b>
            <small>Neighbors upvote what needs attention.</small>
          </div>
        </div>
        <ArrowRight className="solution-arrow" size={17} />
        <div className="solution-step">
          <span className="solution-icon solution-icon-green">
            <Wrench size={18} />
          </span>
          <div>
            <b>
              <i>03</i> Track the fix
            </b>
            <small>Authority assigns the responsible government agency.</small>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1164px] px-4 pt-12 sm:px-6 lg:px-0" aria-label="3D India civic issue map">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="eyebrow muted-eyebrow">LIVE GEOGRAPHIC TRACKER</div>
            <h2 className="mt-2 font-['DM_Serif_Display',Georgia,serif] text-[29px] font-normal tracking-[-0.035em] text-[#26392e]">
              Civic reports across India<span className="text-[#dc754e]">.</span>
            </h2>
            <p className="mt-1 text-xs text-[#737c73]">
              Rotate and zoom the 3D map to explore active reports with pinned coordinates.
            </p>
          </div>
          <Link to="/map" className="text-link">
            Open full map view <ArrowUpRight size={15} />
          </Link>
        </div>
        <IndiaIssueMap />
      </section>

      <section className="feed-section" id="issues">
        <div className="feed-heading">
          <div>
            <div className="eyebrow muted-eyebrow">CIVICFIX ISSUE TRACKER</div>
            <h2>
              Local problems. Visible progress<span>.</span>
            </h2>
            <p>See what’s been reported nearby and which government organization is fixing it.</p>
          </div>
          <Link to={reportPath} className="text-link">
            <Plus size={15} /> Report an issue <ArrowUpRight size={16} />
          </Link>
        </div>

        <div className="filter-bar">
          <div className="filter-cats">
            {categories.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`filter-chip ${category === c ? 'selected' : ''}`}
              >
                {c}
              </button>
            ))}
            {user && (
              <button
                onClick={() => setMineOnly((m) => !m)}
                className={`filter-chip ${mineOnly ? 'selected' : ''}`}
              >
                My reports
              </button>
            )}
          </div>
          <div className="filter-selects">
            <div className="search-inline">
              <Search size={13} />
              <input
                aria-label="Search issues"
                placeholder="Search…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option>All statuses</option>
              <option>Pending</option>
              <option>In Progress</option>
              <option>Resolved</option>
            </select>
            <select aria-label="Sort issues" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="upvoted">Most upvoted</option>
            </select>
          </div>
        </div>

        {error ? (
          <div className="empty-state">
            <h3>We couldn’t load local reports.</h3>
            <p>{error}</p>
            <Button onClick={() => setReloadTick((t) => t + 1)} variant="outline">
              Retry
            </Button>
          </div>
        ) : loading ? (
          <div className="issue-grid">
            {[1, 2, 3].map((n) => (
              <Skeleton key={n} />
            ))}
          </div>
        ) : items.length ? (
          <div className="issue-grid">
            {items.map((issue, i) => (
              <motion.div
                key={issue.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
              >
                <IssueCard issue={issue} />
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-icon">
              <MapPin />
            </span>
            <h3>Nothing reported in this view.</h3>
            <p>When something needs fixing, report it here and track the response from start to finish.</p>
            <Link className="btn btn-outline" to={reportPath}>
              <Plus size={16} />
              Report a problem
            </Link>
          </div>
        )}
      </section>

      <section className="bottom-cta">
        <div className="cta-mark">
          <Wrench size={21} />
        </div>
        <div>
          <div className="eyebrow muted-eyebrow">SPOTTED SOMETHING?</div>
          <h3>Put a local problem on the map.</h3>
          <p>Give your neighbors and local team the details they need to act.</p>
        </div>
        <Link to={reportPath} className="btn btn-primary">
          Start a report
          <ArrowUpRight size={16} />
        </Link>
        <div className="cta-deco" />
      </section>
    </>
  );
}
