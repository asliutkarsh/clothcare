import { Link } from 'react-router';
import { code, contact } from '../lib/site';

/** The links that belong at the bottom of every public page. */
export const SiteLinks = () => (
  <nav className="sitelinks" aria-label="About ClothCare">
    <Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link>{contact ? <a href={`mailto:${contact}`}>Contact</a> : <Link to="/privacy#contact">Contact</Link>}
    <a href={code} rel="noreferrer">GitHub</a><a href={`${code}/blob/main/LICENSE`} rel="noreferrer">MIT licence</a>
  </nav>
);
