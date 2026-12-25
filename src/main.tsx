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
import './styles/start.css';
import './styles/daily.css';
import './styles/play.css';
import './styles/smart.css';
import './styles/learn.css';
import { lazy, StrictMode, Suspense, useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useRouteError } from 'react-router';
import { DialogHost } from './components/dialog';
import { Page, Shell } from './components/shell';
import { Button, Empty } from './components/ui';
import { keepSynced, useAccount } from './lib/account';
import { enter, entered, started } from './lib/front';
import { onAppOpened } from './lib/google';
import { onReminderTap } from './lib/reminder';
import { onWidget } from './lib/widget';
import { applyTheme, handleBackButton, native, savedTheme } from './lib/native';
import { watchUpdates } from './lib/update';
import { onShared } from './lib/shared';
import { DataProvider, useData } from './lib/store';
import AddMany from './screens/AddMany';
import Ask from './screens/Ask';
import Allow from './screens/Allow';
import Builder from './screens/Builder';
import Calendar from './screens/Calendar';
import Capsule from './screens/Capsule';
import Challenges from './screens/Challenges';
import Connect from './screens/Connect';
import Diary from './screens/Diary';
import Helpers from './screens/Helpers';
import Ideas from './screens/Ideas';
import Insights from './screens/Insights';
import Laundry from './screens/Laundry';
import { Privacy, Terms } from './screens/Legal';
import LetGo from './screens/LetGo';
import Look from './screens/Look';
import Missing from './screens/Missing';
import Mix from './screens/Mix';
import More from './screens/More';
import Order from './screens/Order';
import Outfits from './screens/Outfits';
import Piece from './screens/Piece';
import PieceEdit from './screens/PieceEdit';
import Recap from './screens/Recap';
import Picture from './screens/Picture';
import Season from './screens/Season';
import Settings from './screens/Settings';
import Shared from './screens/Shared';
import SignedIn from './screens/SignedIn';
import Snap from './screens/Snap';
import Start from './screens/Start';
import Today from './screens/Today';
import Trip from './screens/Trip';
import Trips from './screens/Trips';
import Wardrobe from './screens/Wardrobe';
import Wishlist, { WishScreen } from './screens/Wishlist';
import Year from './screens/Year';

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
/** Someone new to the website sees what this is first, then everyone new is taken through the first steps. The rest go straight to their clothes. */
function Door() {
  const { piece } = useData();
  const account = useAccount();
  const { pathname } = useLocation();
  const blank = pathname === '/' && !piece.size;
  const greet = Landing && !native && blank && !entered();
  useEffect(() => { if (!greet) enter(); }, [greet]);
  if (greet) return <Front />;
  if (blank && !started() && !account) return account === null ? <Navigate to="/start" replace /> : <div className="boot" />;
  return <Shell />;
}

const router = createBrowserRouter([{
  element: <DataProvider loading={<div className="boot" />}><DialogHost><Outlet /></DialogHost></DataProvider>, errorElement: <Oops />,
  children: [{ element: <Door />, errorElement: <Oops />, children: [
    { path: '/', element: <Today /> }, { path: '/wardrobe', element: <Wardrobe /> }, { path: '/wardrobe/new', element: <PieceEdit /> }, { path: '/wardrobe/new/many', element: <AddMany /> }, { path: '/wardrobe/new/order', element: <Order /> }, { path: '/wishlist', element: <Wishlist /> }, { path: '/wishlist/:id', element: <WishScreen /> }, { path: '/wardrobe/:id', element: <Piece /> }, { path: '/wardrobe/:id/edit', element: <PieceEdit /> },
    { path: '/outfits', element: <Outfits /> }, { path: '/outfits/new', element: <Builder /> }, { path: '/outfits/:id', element: <Look /> }, { path: '/outfits/:id/edit', element: <Builder /> },
    { path: '/calendar', element: <Calendar /> }, { path: '/diary', element: <Diary /> }, { path: '/diary/new', element: <Snap /> }, { path: '/shared', element: <Shared /> }, { path: '/laundry', element: <Laundry /> }, { path: '/shuffle', element: <Mix /> }, { path: '/ideas', element: <Ideas /> }, { path: '/ideas/picture', element: <Picture /> }, { path: '/ideas/missing', element: <Missing /> }, { path: '/ideas/year', element: <Year /> }, { path: '/ideas/capsule', element: <Capsule /> }, { path: '/ideas/challenge', element: <Challenges /> }, { path: '/ideas/ask', element: <Ask /> }, { path: '/ideas/season', element: <Season /> }, { path: '/let-go', element: <LetGo /> }, { path: '/insights', element: <Insights /> }, { path: '/trips', element: <Trips /> }, { path: '/trips/:id', element: <Trip /> },
    { path: '/more', element: <More /> }, { path: '/settings', element: <Settings /> }, { path: '/connect', element: <Connect /> }, { path: '/settings/ai', element: <Helpers /> }, { path: '*', element: <Lost /> },
  ] }, { path: '/privacy', element: <Privacy />, errorElement: <Oops /> }, { path: '/terms', element: <Terms />, errorElement: <Oops /> }, { path: '/start', element: <Start />, errorElement: <Oops /> }, { path: '/connect/allow', element: <Allow />, errorElement: <Oops /> }, { path: '/signed-in', element: <SignedIn />, errorElement: <Oops /> }, { path: '/recap', element: <Recap />, errorElement: <Oops /> }, { path: '/welcome', element: <Front />, errorElement: <Oops /> }],
}]);

onReminderTap((to) => void router.navigate(to));
onShared((to) => void router.navigate(to));
onWidget((to) => void router.navigate(to));
onAppOpened((to) => void router.navigate(to, { replace: true }));
watchUpdates();
const root = document.getElementById('root')!, written = document.getElementById('written');
// A public page arrives already written out. It makes way once the real one is there.
if (written) { const o = new MutationObserver(() => { if (root.firstElementChild && !root.querySelector('.boot')) { o.disconnect(); written.remove(); } }); o.observe(root, { childList: true, subtree: true }); }
createRoot(root).render(<StrictMode><MotionConfig reducedMotion="user"><RouterProvider router={router} /></MotionConfig></StrictMode>);
