import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowUp,
  Building2,
  CalendarDays,
  CircleHelp,
  Construction,
  MapPin,
  Shield,
  Trash2,
  Waves,
  Zap,
} from 'lucide-react';
import { asset, type Issue } from '../api/client';

export function Button({
  children,
  variant = 'primary',
  className = '',
  ...props
}: {
  children: ReactNode;
  variant?: 'primary' | 'outline' | 'ghost';
  className?: string;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button className={`btn btn-${variant} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Status({ status }: { status: string }) {
  return (
    <span className={`status status-${status.toLowerCase().replace(' ', '-')}`}>
      <i />
      {status}
    </span>
  );
}

const catIcon: Record<string, typeof Waves> = {
  Roads: Construction,
  Sanitation: Trash2,
  'Water Supply': Waves,
  Electricity: Zap,
  'Public Safety': Shield,
  Other: CircleHelp,
};

export function Category({ category }: { category: string }) {
  const Icon = catIcon[category] ?? CircleHelp;
  return (
    <span className={`category category-${category.toLowerCase().replaceAll(' ', '-')}`}>
      <Icon size={14} />
      {category}
    </span>
  );
}

export function IssueCard({ issue }: { issue: Issue }) {
  const date = new Date(issue.created_at).toLocaleDateString('en', {
    month: 'short',
    day: 'numeric',
  });
  return (
    <motion.article className="issue-card" whileHover={{ y: -5, transition: { duration: 0.18 } }}>
      <Link className="card-link" to={`/issues/${issue.id}`} aria-label={`View ${issue.title}`} />
      <div
        className="card-cover"
        style={issue.image_url ? { backgroundImage: `url(${asset(issue.image_url)})` } : {}}
      >
        {!issue.image_url && (
          <div className="cover-art">
            <span className="art-orb" />
            <span className="art-block" />
            <span className="art-line" />
          </div>
        )}
        <Category category={issue.category} />
        <Status status={issue.status} />
      </div>
      <div className="card-body">
        <h3>{issue.title}</h3>
        <p className="card-desc">{issue.description}</p>
        <div className="card-meta">
          <span>
            <MapPin size={14} />
            {issue.location}
          </span>
          <span>
            <CalendarDays size={14} />
            {date}
          </span>
        </div>
        {issue.assigned_organization_name && (
          <div className="card-org-pill">
            <Building2 size={12} />
            <span>{issue.assigned_organization_name}</span>
            <b>{issue.latest_progress_percent ?? 0}%</b>
          </div>
        )}
        <div className="card-foot">
          <span className="reported-by">
            {issue.reporter_name ? `By ${issue.reporter_name}` : 'Reported by a neighbor'}
          </span>
          <span className="votes">
            <ArrowUp size={15} />
            {issue.upvote_count}
          </span>
        </div>
      </div>
    </motion.article>
  );
}

export function Skeleton() {
  return (
    <div className="skeleton-card">
      <div className="skeleton cover-skel" />
      <div className="skeleton line-skel" />
      <div className="skeleton line-skel short" />
      <div className="skeleton line-skel" />
    </div>
  );
}
