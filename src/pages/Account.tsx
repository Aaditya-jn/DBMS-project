import {useEffect,useMemo,useState} from 'react';
import {Link} from 'react-router-dom';
import {ArrowUpRight,Check,Mail,MapPin,ShieldCheck,ThumbsUp,UserRound,Wrench} from 'lucide-react';
import {api,type Issue} from '../api/client';
import {useAuth} from '../context/AuthContext';
import {IssueCard} from '../components/ui';

type View='reports'|'upvoted';
export function Account(){
  const {user}=useAuth();
  const [issues,setIssues]=useState<Issue[]>([]);
  const [view,setView]=useState<View>('reports');
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{api.issues().then(data=>setIssues(data.items)).catch(e=>setError(e.message)).finally(()=>setLoading(false))},[]);
  const reports=useMemo(()=>issues.filter(issue=>issue.reporter_id===user?.id),[issues,user?.id]);
  const upvoted=useMemo(()=>issues.filter(issue=>issue.has_upvoted),[issues]);
  const resolved=reports.filter(issue=>issue.status==='Resolved').length;
  const votesReceived=reports.reduce((total,issue)=>total+issue.upvote_count,0);
  const accountRole=user?.role.toLowerCase()==='authority'?'Authority':user?.role.toLowerCase()==='admin'?'Administrator':'Citizen';
  const visible=view==='reports'?reports:upvoted;
  if(!user)return null;
  return <section className="account-page">
    <div className="account-heading"><div><div className="eyebrow muted-eyebrow"><UserRound size={14}/> CITIZEN ACCOUNT</div><h1>Your CivicFix activity<span>.</span></h1><p>Follow the reports you’ve shared and the issues you’ve supported.</p></div><Link to="/report" className="btn btn-primary"><Wrench size={15}/>Report a problem<ArrowUpRight size={15}/></Link></div>
    <div className="account-layout">
      <aside className="account-profile"><div className="profile-avatar">{user.name.trim().slice(0,1).toUpperCase()}</div><span className="profile-kicker">CITIZEN PROFILE</span><h2>{user.name}</h2><span className="profile-role"><ShieldCheck size={13}/> CivicFix {accountRole.toLowerCase()}</span><div className="profile-divider"/><div className="profile-detail"><Mail size={15}/><span><small>EMAIL ADDRESS</small><b>{user.email}</b></span></div><div className="profile-detail"><UserRound size={15}/><span><small>ACCOUNT TYPE</small><b>{accountRole}</b></span></div>{user.department_title&&<div className="profile-detail"><ShieldCheck size={15}/><span><small>DEPARTMENT</small><b>{user.department_title}</b></span></div>}<div className="profile-note"><Check size={15}/> Your account activity is private to you.</div></aside>
      <div className="account-main"><div className="account-stats"><div className="account-stat"><span className="account-stat-icon"><MapPin size={17}/></span><span><b>{reports.length}</b><small>Reports submitted</small></span></div><div className="account-stat"><span className="account-stat-icon orange"><ThumbsUp size={17}/></span><span><b>{upvoted.length}</b><small>Issues upvoted</small></span></div><div className="account-stat"><span className="account-stat-icon orange"><ArrowUpRight size={17}/></span><span><b>{votesReceived}</b><small>Upvotes received</small></span></div><div className="account-stat"><span className="account-stat-icon green"><Check size={17}/></span><span><b>{resolved}</b><small>Your reports resolved</small></span></div></div>
        <div className="account-history"><div className="account-history-heading"><div><div className="eyebrow muted-eyebrow">YOUR ACTIVITY</div><h2>Reports &amp; support</h2></div><div className="account-tabs"><button className={view==='reports'?'active':''} onClick={()=>setView('reports')}>My reports <span>{reports.length}</span></button><button className={view==='upvoted'?'active':''} onClick={()=>setView('upvoted')}>Upvoted <span>{upvoted.length}</span></button></div></div>
          {error?<div className="account-empty"><h3>Activity couldn’t load.</h3><p>{error}</p></div>:loading?<div className="account-empty"><span className="account-loading-dot"/><p>Loading your activity…</p></div>:visible.length?<div className="account-issue-grid">{visible.map(issue=><IssueCard key={issue.id} issue={issue}/>)}</div>:<div className="account-empty"><span className="account-empty-icon">{view==='reports'?<MapPin size={20}/>:<ThumbsUp size={20}/>}</span><h3>{view==='reports'?'No reports yet.':'No upvotes yet.'}</h3><p>{view==='reports'?'When you report a local problem, it will show up here so you can follow its progress.':'Issues you upvote will be saved here so you can check their status.'}</p>{view==='reports'&&<Link className="text-link" to="/report">Report your first issue <ArrowUpRight size={15}/></Link>}</div>}
        </div>
      </div>
    </div>
  </section>
}
