import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Authenticator } from '@aws-amplify/ui-react';
import { StorageImage } from '@aws-amplify/ui-react-storage';
import { generateClient } from 'aws-amplify/data';
import { uploadData, remove as removeFile } from 'aws-amplify/storage';
import { get } from 'aws-amplify/api';
import { fetchAuthSession } from 'aws-amplify/auth';
import type { Schema } from '../amplify/data/resource';
import './App.css';

const client = generateClient<Schema>();
type Item = Schema['Item']['type'] & { owner?: string | null };
type Kind = 'LOST' | 'FOUND';
type Filter = 'ALL' | 'LOST' | 'FOUND' | 'RETURNED';

const FILTERS: Filter[] = ['ALL', 'LOST', 'FOUND', 'RETURNED'];
const emptyForm = { title: '', description: '', location: '', status: 'LOST' as Kind };

const ICONS: Record<string, string> = {
  plus: 'M12 5v14M5 12h14',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  check: 'M20 6 9 17l-5-5',
  pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  x: 'M18 6 6 18M6 6l12 12',
  camera:
    'M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
};

function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

function Board({ signOut }: { signOut?: () => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [isAdmin, setIsAdmin] = useState(false);
  const [me, setMe] = useState('');
  const [email, setEmail] = useState('');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  async function load() {
    try {
      // forceRefresh so a newly added group (Users/Admins) shows up in the token
      const session = await fetchAuthSession({ forceRefresh: true });
      const groups = (session.tokens?.accessToken.payload['cognito:groups'] as string[]) ?? [];
      setIsAdmin(groups.includes('Admins'));
      setMe((session.tokens?.idToken?.payload.sub as string) ?? '');
      setEmail((session.tokens?.idToken?.payload.email as string) ?? '');

      const { data } = await client.models.Item.list();
      setItems([...data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')));

      try {
        const res = await get({
          apiName: 'wapsi-api',
          path: 'stats',
          options: { headers: { Authorization: session.tokens?.idToken?.toString() ?? '' } },
        }).response;
        setStats((await res.body.json()) as Record<string, number>);
      } catch (err) {
        console.error('stats call failed', err);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  function pickFile(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(f ? URL.createObjectURL(f) : '');
  }

  function closeModal() {
    setOpen(false);
    setError('');
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      let photoKey: string | undefined;
      if (file) {
        const name = `${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`;
        const result = await uploadData({
          path: `item-photos/${name}`,
          data: file,
          options: { contentType: file.type },
        }).result;
        photoKey = result.path;
      }
      await client.models.Item.create({ ...form, photoKey });
      setForm(emptyForm);
      setFile(null);
      if (preview) URL.revokeObjectURL(preview);
      setPreview('');
      setOpen(false);
      notify('Item posted');
      await load();
    } catch (err) {
      console.error(err);
      setError('Could not post: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  async function markReturned(id: string) {
    await client.models.Item.update({ id, status: 'RETURNED' });
    notify('Marked as returned');
    load();
  }

  async function deleteItem(item: Item) {
    if (!window.confirm(`Delete "${item.title}"? This cannot be undone.`)) return;
    try {
      await client.models.Item.delete({ id: item.id });
      if (item.photoKey) {
        try {
          await removeFile({ path: item.photoKey });
        } catch (err) {
          console.warn('photo not removed', err);
        }
      }
      notify('Post deleted');
      await load();
    } catch (err) {
      console.error(err);
      notify('Could not delete this post');
    }
  }

  const canManage = (i: Item) => isAdmin || (!!me && !!i.owner && i.owner.startsWith(me));
  const count = (f: Filter) =>
    f === 'ALL' ? items.length : items.filter((i) => i.status === f).length;
  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) =>
      (filter === 'ALL' || i.status === filter) &&
      (!q || `${i.title} ${i.location ?? ''} ${i.description ?? ''}`.toLowerCase().includes(q)),
  );

  return (
    <div className="app">
      <header className="nav">
        <div className="nav-inner">
          <div className="brand">
            <span className="logo">W</span>
            <span className="brand-name">Wapsi</span>
          </div>
          <div className="nav-right">
            {isAdmin && <span className="pill admin">Admin</span>}
            {email && <span className="email">{email}</span>}
            <button className="btn ghost sm" onClick={signOut}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        <section className="hero">
          <div>
            <p className="eyebrow">Campus Lost &amp; Found</p>
            <h1>Lost it? Found it? Let&rsquo;s get it back.</h1>
            <p className="sub">
              Post an item with a photo, and help it find its way home. Admins verify and close the
              loop.
            </p>
          </div>
          <button className="btn primary lg" onClick={() => setOpen(true)}>
            <Icon name="plus" /> Report an item
          </button>
        </section>

        <section className="stats">
          <div className="stat lost">
            <span className="stat-lbl">Lost</span>
            <span className="stat-num">{stats.LOST ?? 0}</span>
          </div>
          <div className="stat found">
            <span className="stat-lbl">Found</span>
            <span className="stat-num">{stats.FOUND ?? 0}</span>
          </div>
          <div className="stat returned">
            <span className="stat-lbl">Returned</span>
            <span className="stat-num">{stats.RETURNED ?? 0}</span>
          </div>
        </section>

        <section className="toolbar">
          <div className="search">
            <Icon name="search" size={16} />
            <input
              placeholder="Search by item, place or description"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="tabs">
            {FILTERS.map((f) => (
              <button
                key={f}
                className={`tab ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f === 'ALL' ? 'All' : f.charAt(0) + f.slice(1).toLowerCase()}
                <span className="count">{count(f)}</span>
              </button>
            ))}
          </div>
        </section>

        {loading ? (
          <section className="grid">
            {[1, 2, 3].map((n) => (
              <div key={n} className="item skeleton" />
            ))}
          </section>
        ) : shown.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">
              <Icon name="search" size={28} />
            </div>
            <h3>Nothing here yet</h3>
            <p>Try another filter, or report the first item.</p>
          </div>
        ) : (
          <section className="grid">
            {shown.map((i) => (
              <article key={i.id} className="item">
                <div className="media">
                  {i.photoKey ? (
                    <StorageImage alt={i.title} path={i.photoKey} className="photo" />
                  ) : (
                    <div className="photo placeholder">
                      <Icon name="camera" size={26} />
                      <span>No photo</span>
                    </div>
                  )}
                  <span className={`pill status ${(i.status ?? '').toLowerCase()}`}>
                    {i.status}
                  </span>
                </div>
                <div className="body">
                  <h3>{i.title}</h3>
                  {i.location && (
                    <p className="loc">
                      <Icon name="pin" size={14} /> {i.location}
                    </p>
                  )}
                  {i.description && <p className="desc">{i.description}</p>}
                  {canManage(i) && (
                    <div className="actions">
                      {i.status !== 'RETURNED' && (
                        <button className="btn success sm" onClick={() => markReturned(i.id)}>
                          <Icon name="check" size={15} /> Mark returned
                        </button>
                      )}
                      <button className="btn danger sm" onClick={() => deleteItem(i)}>
                        <Icon name="trash" size={15} /> Delete
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </section>
        )}
      </main>

      {open && (
        <div className="overlay" onClick={closeModal}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h2>Report an item</h2>
              <button className="icon-btn" onClick={closeModal} aria-label="Close">
                <Icon name="x" />
              </button>
            </div>
            <form onSubmit={submit} className="form">
              <div className="seg">
                <button
                  type="button"
                  className={form.status === 'LOST' ? 'on lost' : ''}
                  onClick={() => setForm({ ...form, status: 'LOST' })}
                >
                  I lost something
                </button>
                <button
                  type="button"
                  className={form.status === 'FOUND' ? 'on found' : ''}
                  onClick={() => setForm({ ...form, status: 'FOUND' })}
                >
                  I found something
                </button>
              </div>
              <input
                required
                placeholder="What is it? (e.g. Black watch)"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
              <input
                placeholder="Where? (e.g. New Building, 1st floor)"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
              <textarea
                placeholder="Describe it (colour, brand, marks...)"
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
              <label className="drop">
                {preview ? (
                  <img src={preview} alt="Preview" />
                ) : (
                  <>
                    <Icon name="camera" size={22} />
                    <span>Add a photo (optional)</span>
                  </>
                )}
                <input type="file" accept="image/*" onChange={pickFile} />
              </label>
              {error && <p className="error">{error}</p>}
              <button className="btn primary lg" type="submit" disabled={busy}>
                {busy ? 'Posting...' : 'Post item'}
              </button>
            </form>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

export default function App() {
  return (
    <div className="auth-shell">
      <Authenticator socialProviders={['google']}>
        {({ signOut }) => <Board signOut={signOut} />}
      </Authenticator>
    </div>
  );
}
