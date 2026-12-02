import { APP_NAME } from '../utils/constants'

/** Shown when the Supabase environment variables are missing. */
export default function SetupNotice() {
  return (
    <div className="setup-screen">
      <div className="setup-card">
        <span className="brand-mark brand-mark-lg">Z</span>
        <h1>{APP_NAME} needs a database</h1>
        <p>Connect Supabase to start the app:</p>
        <ol>
          <li>
            Create a free project at <strong>supabase.com</strong>.
          </li>
          <li>
            Open <strong>SQL Editor</strong>, paste <code>database/schema.sql</code> and click Run.
          </li>
          <li>
            Copy <code>.env.example</code> to <code>.env</code> and fill in <code>VITE_SUPABASE_URL</code> and{' '}
            <code>VITE_SUPABASE_ANON_KEY</code> (Project Settings → API).
          </li>
          <li>Restart the dev server.</li>
        </ol>
      </div>
    </div>
  )
}
