import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/dm-sans/wght.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './styles/tokens.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/app.css';
import './styles/motion.css';
import './styles/features.css';
import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useRouteError } from 'react-router';
import { DialogHost } from './components/dialog';
import { Page, Shell } from './components/shell';
import { Button, Empty } from './components/ui';
import { keepSynced } from './lib/account';
import { enter, entered } from './lib/front';
import { onReminderTap } from './lib/reminder';
import { applyTheme, handleBackButton, native, savedTheme } from './lib/native';
import { DataProvider, useData } from './lib/store';
import AddMany from './screens/AddMany';
import Builder from './screens/Builder';
import Calendar from './screens/Calendar';
import Insights from './screens/Insights';
import Laundry from './screens/Laundry';
import LetGo from './screens/LetGo';
import Look from './screens/Look';
import Mix from './screens/Mix';
import More from './screens/More';
import Outfits from './screens/Outfits';
import Piece from './screens/Piece';
import PieceEdit from './screens/PieceEdit';
import Recap from './screens/Recap';
import Privacy from './screens/Privacy';
import Settings from './screens/Settings';
import Today from './screens/Today';
import Trip from './screens/Trip';
import Trips from './screens/Trips';
import Wardrobe from './screens/Wardrobe';
import Wishlist, { WishScreen } from './screens/Wishlist';

applyTheme(savedTheme());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (!document.querySelector('.land')) applyTheme(savedTheme()); });
handleBackButton();
keepSynced();
// The Android app already carries its files, so only the website needs the offline copy.
if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');

function Oops() {
  console.error(useRouteError());
  return <div className="oops"><Empty icon="info" title="Something went wrong" action={<Button onClick={() => location.assign('/')}>Start again</Button>}>Your wardrobe is safe on this device.</Empty></div>;
}
const Lost = () => <Page slug="lost" title="Not found"><Empty icon="search" title="There’s nothing here" action={<Button to="/">Go to today</Button>}>The link may be old or mistyped.</Empty></Page>;

// The front page belongs to the website. The Android build leaves it out, and if it can't be fetched the wardrobe opens instead.
const Landing = import.meta.env.MODE === 'android' ? undefined : lazy(() => import('./landing/Landing').catch(() => ({ default: Shell })));
const Front = () => (Landing ? <Suspense fallback={<div className="boot" />}><Landing /></Suspense> : <Navigate to="/" replace />);
/** Someone new to the website sees what this is first. Everyone else goes straight to their clothes. */
function Door() {
  const { piece } = useData();
  const { pathname } = useLocation();
  const greet = Landing && !native && pathname === '/' && !piece.size && !entered();
  useEffect(() => { if (!greet) enter(); }, [greet]);
  return greet ? <Front /> : <Shell />;
}

const router = createBrowserRouter([{
  element: <DataProvider loading={<div className="boot" />}><DialogHost><Outlet /></DialogHost></DataProvider>, errorElement: <Oops />,
  children: [{ element: <Door />, errorElement: <Oops />, children: [
    { path: '/', element: <Today /> }, { path: '/wardrobe', element: <Wardrobe /> }, { path: '/wardrobe/new', element: <PieceEdit /> }, { path: '/wardrobe/new/many', element: <AddMany /> }, { path: '/wishlist', element: <Wishlist /> }, { path: '/wishlist/:id', element: <WishScreen /> }, { path: '/wardrobe/:id', element: <Piece /> }, { path: '/wardrobe/:id/edit', element: <PieceEdit /> },
    { path: '/outfits', element: <Outfits /> }, { path: '/outfits/new', element: <Builder /> }, { path: '/outfits/:id', element: <Look /> }, { path: '/outfits/:id/edit', element: <Builder /> },
    { path: '/calendar', element: <Calendar /> }, { path: '/laundry', element: <Laundry /> }, { path: '/shuffle', element: <Mix /> }, { path: '/let-go', element: <LetGo /> }, { path: '/insights', element: <Insights /> }, { path: '/trips', element: <Trips /> }, { path: '/trips/:id', element: <Trip /> },
    { path: '/more', element: <More /> }, { path: '/settings', element: <Settings /> }, { path: '/privacy', element: <Privacy /> }, { path: '*', element: <Lost /> },
  ] }, { path: '/recap', element: <Recap />, errorElement: <Oops /> }, { path: '/welcome', element: <Front />, errorElement: <Oops /> }],
}]);

onReminderTap((to) => void router.navigate(to));
createRoot(document.getElementById('root')!).render(<StrictMode><MotionConfig reducedMotion="user"><RouterProvider router={router} /></MotionConfig></StrictMode>);
