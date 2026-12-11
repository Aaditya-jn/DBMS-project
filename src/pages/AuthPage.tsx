import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Check, MapPin, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/ui';

export function AuthPage({ signup = false }: { signup?: boolean }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [departmentTitle, setDepartmentTitle] = useState('');
  const [setupKey, setSetupKey] = useState('');
  const [authoritySetupMode, setAuthoritySetupMode] = useState(false);
  const [authorityExists, setAuthorityExists] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const { login, signup: register, setupAuthority } = useAuth();
  const nav = useNavigate();

  useEffect(() => {
    api
      .setupStatus()
      .then((res) => setAuthorityExists(Boolean(res?.authority_exists)))
      .catch(() => setAuthorityExists(true));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (authoritySetupMode) {
        await setupAuthority({
          name,
          email,
          password,
          department_title: departmentTitle,
          setup_key: setupKey,
        });
        nav('/admin');
      } else if (signup) {
        await register(name, email, password);
        nav('/');
      } else {
        await login(email, password);
        nav('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-layout">
      <div className="auth-form-side">
        <Link to="/" className="back-link">
          <ArrowLeft size={16} /> Back to the neighborhood
        </Link>
        <div className="auth-card">
          <div className="auth-emblem">
            {authoritySetupMode ? <ShieldCheck size={22} /> : <MapPin size={22} />}
          </div>
          <div className="eyebrow muted-eyebrow">
            {authoritySetupMode
              ? 'INITIAL AUTHORITY PROVISIONING'
              : signup
                ? 'YOUR NEIGHBORHOOD, TOGETHER'
                : 'WELCOME BACK'}
          </div>
          <h1>
            {authoritySetupMode
              ? 'Authority setup.'
              : signup
                ? 'Make yourself at home.'
                : 'Good to see you.'}
          </h1>
          <p>
            {authoritySetupMode
              ? 'No Authority officer exists yet. Enter your server setup key to provision the first Authority account.'
              : signup
                ? 'Create a citizen account to report civic issues and track repairs.'
                : 'Sign in with your citizen or authority credentials.'}
          </p>

          <form onSubmit={submit} className="form-stack">
            {(signup || authoritySetupMode) && (
              <label>
                Your name
                <input
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Sam Patel"
                />
              </label>
            )}

            {authoritySetupMode && (
              <>
                <label>
                  Authority department / office
                  <input
                    required
                    value={departmentTitle}
                    onChange={(e) => setDepartmentTitle(e.target.value)}
                    placeholder="e.g. Municipal Commissioner Office"
                  />
                </label>
                <label>
                  Server authority setup key
                  <input
                    type="password"
                    required
                    value={setupKey}
                    onChange={(e) => setSetupKey(e.target.value)}
                    placeholder="Enter AUTHORITY_SETUP_KEY from backend/.env"
                  />
                </label>
              </>
            )}

            <label>
              Email address
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <label>
              Password
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </label>
            {error && <div className="form-error">{error}</div>}
            <Button type="submit" disabled={busy} className="full-btn">
              {busy
                ? 'One moment…'
                : authoritySetupMode
                  ? 'Provision first Authority'
                  : signup
                    ? 'Create citizen account'
                    : 'Log in'}
              <ArrowUpRight size={16} />
            </Button>
          </form>

          <div className="auth-switch">
            {authoritySetupMode ? (
              <>
                Back to standard login?{' '}
                <button
                  type="button"
                  className="inline-link-btn"
                  onClick={() => {
                    setAuthoritySetupMode(false);
                    setError('');
                  }}
                >
                  Log in
                </button>
              </>
            ) : (
              <>
                {signup ? 'Already part of the neighborhood?' : 'New around here?'}{' '}
                <Link to={signup ? '/login' : '/signup'}>{signup ? 'Log in' : 'Join as a citizen'}</Link>
              </>
            )}
          </div>

          {!authorityExists && !signup && !authoritySetupMode && (
            <div className="demo-login" style={{ justifyContent: 'space-between' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldCheck size={16} />
                No Authority account configured yet
              </span>
              <button
                type="button"
                className="inline-link-btn"
                onClick={() => {
                  setAuthoritySetupMode(true);
                  setError('');
                }}
              >
                Setup Authority
              </button>
            </div>
          )}
        </div>
        <div className="auth-foot">
          A little care goes a long way <span>✳</span>
        </div>
      </div>

      <div className="auth-art">
        <div className="auth-art-copy">
          <span className="auth-kicker">A NOTE FROM YOUR NEIGHBORS</span>
          <h2>
            “The best communities
            <br />
            are the ones that
            <br />
            <em>show up.</em>”
          </h2>
          <p>Every report makes the places we share a little more like home.</p>
          <div className="auth-art-bottom">
            <span>
              <Check size={16} /> Seen by neighbors
            </span>
            <span>
              <Check size={16} /> Assigned to agencies
            </span>
          </div>
        </div>
        <div className="auth-art-shape shape-one" />
        <div className="auth-art-shape shape-two" />
        <div className="auth-art-pin">
          <MapPin size={33} fill="currentColor" />
        </div>
      </div>
    </section>
  );
}
