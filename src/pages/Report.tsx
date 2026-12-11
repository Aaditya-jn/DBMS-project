import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Camera, Check, LocateFixed, MapPin, X } from 'lucide-react';
import { api, asset } from '../api/client';
import { Button } from '../components/ui';

const categories = ['Roads', 'Sanitation', 'Water Supply', 'Electricity', 'Public Safety', 'Other'];
const priorities = ['Low', 'Medium', 'High', 'Critical'];

export function Report() {
  const { id } = useParams();
  const isEditing = Boolean(id);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Roads');
  const [priority, setPriority] = useState('Medium');
  const [location, setLocation] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [existingImageUrl, setExistingImageUrl] = useState<string | null>(null);
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [loadingInitial, setLoadingInitial] = useState(isEditing);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const nav = useNavigate();

  useEffect(() => {
    if (!id) return;
    setLoadingInitial(true);
    api
      .issue(Number(id))
      .then((issue) => {
        setTitle(issue.title);
        setDescription(issue.description);
        setCategory(issue.category);
        setPriority(issue.priority || 'Medium');
        setLocation(issue.location);
        if (issue.latitude !== null && issue.longitude !== null) {
          setCoords({ lat: issue.latitude, lng: issue.longitude });
        }
        setExistingImageUrl(issue.image_url);
        setRemoveExistingPhoto(false);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load issue'))
      .finally(() => setLoadingInitial(false));
  }, [id]);

  useEffect(() => {
    if (photo) {
      const objectUrl = URL.createObjectURL(photo);
      setPreviewUrl(objectUrl);
      return () => URL.revokeObjectURL(objectUrl);
    }
    if (existingImageUrl && !removeExistingPhoto) {
      setPreviewUrl(asset(existingImageUrl));
    } else {
      setPreviewUrl('');
    }
  }, [photo, existingImageUrl, removeExistingPhoto]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const data = new FormData();
    data.append('title', title);
    data.append('description', description);
    data.append('category', category);
    data.append('priority', priority);
    data.append('location', location);
    if (coords) {
      data.append('latitude', String(coords.lat));
      data.append('longitude', String(coords.lng));
    }
    if (photo) {
      data.append('photo', photo);
    } else if (isEditing && removeExistingPhoto) {
      data.append('remove_photo', 'true');
    }

    try {
      const issue = isEditing
        ? await api.updateIssue(Number(id), data)
        : await api.createIssue(data);
      nav(`/issues/${issue.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report');
    } finally {
      setBusy(false);
    }
  }

  function locate() {
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setCoords({ lat: p.coords.latitude, lng: p.coords.longitude });
      },
      () => setError('Location access was unavailable. You can enter the address instead.')
    );
  }

  if (loadingInitial) {
    return <div className="page-loading">Loading issue details…</div>;
  }

  return (
    <section className="form-page">
      <Link to={isEditing ? `/issues/${id}` : '/'} className="back-link">
        <ArrowLeft size={16} /> {isEditing ? 'Back to issue details' : 'Back to the board'}
      </Link>
      <div className="form-page-heading">
        <div className="eyebrow muted-eyebrow">
          {isEditing ? 'UPDATE CIVIC REPORT' : 'A BETTER BLOCK STARTS HERE'}
        </div>
        <h1>
          {isEditing ? 'Edit this report' : 'Tell us what’s going on'}
          <span>.</span>
        </h1>
        <p>Share clear details and a photo so authorities and government organizations can resolve it quickly.</p>
      </div>

      <form className="report-form" onSubmit={submit}>
        <div className="form-section">
          <div className="section-number">01</div>
          <div className="form-section-body">
            <h2>The essentials</h2>
            <p>Give your report a clear, helpful starting point.</p>
            <label>
              What needs attention?
              <input
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Pothole near the park entrance"
              />
              <small>Keep it short and specific.</small>
            </label>

            <div className="two-col-fields">
              <label>
                Category
                <select required value={category} onChange={(e) => setCategory(e.target.value)}>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Priority
                <select required value={priority} onChange={(e) => setPriority(e.target.value)}>
                  {priorities.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              What did you notice?
              <textarea
                required
                minLength={10}
                maxLength={1000}
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell us what happened, when you noticed it, or anything that might help get it fixed."
              />
              <small>{description.length}/1000 characters (min 10)</small>
            </label>

            <label>
              Where is it?
              <div className="location-input">
                <MapPin size={17} />
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Street, landmark, or neighborhood"
                />
                <button type="button" className="locate-btn" onClick={locate}>
                  <LocateFixed size={15} /> Use my location
                </button>
              </div>
              {coords && (
                <small className="coords-note">
                  <Check size={13} /> Location pinned at {coords.lat.toFixed(4)}, {coords.lng.toFixed(4)}
                </small>
              )}
            </label>
          </div>
        </div>

        <div className="form-divider" />

        <div className="form-section">
          <div className="section-number">02</div>
          <div className="form-section-body">
            <h2>
              Upload a photo <span className="optional">OPTIONAL</span>
            </h2>
            <p>Uploaded photos are directly visible to Authority officers and assigned agencies.</p>
            <input
              ref={ref}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                if (f) {
                  setPhoto(f);
                  setRemoveExistingPhoto(false);
                }
              }}
            />
            {previewUrl ? (
              <div className="photo-preview">
                <img src={previewUrl} alt="Report preview" />
                <div>
                  <b>{photo ? photo.name : 'Current uploaded photo'}</b>
                  <span>
                    {photo
                      ? `${(photo.size / 1024 / 1024).toFixed(2)} MB · Ready to upload`
                      : 'Click × to remove or browse below to replace'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPhoto(null);
                    setRemoveExistingPhoto(true);
                    if (ref.current) ref.current.value = '';
                  }}
                  aria-label="Remove photo"
                >
                  <X size={18} />
                </button>
              </div>
            ) : (
              <button type="button" className="upload-drop" onClick={() => ref.current?.click()}>
                <span className="upload-icon">
                  <Camera size={21} />
                </span>
                <b>
                  Drop a photo here, or <u>browse</u>
                </b>
                <span>JPG, PNG, WebP or GIF · Up to 10 MB</span>
              </button>
            )}
          </div>
        </div>

        {error && <div className="form-error report-error">{error}</div>}
        <div className="report-actions">
          <span>
            <Check size={15} /> Your report will be shared with the community and municipal authority.
          </span>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving your report…' : isEditing ? 'Save changes' : 'Submit report'}
            <ArrowUpRight size={16} />
          </Button>
        </div>
      </form>
    </section>
  );
}
