import '@fontsource-variable/geist/wght.css';
import '@fontsource-variable/dm-sans/wght.css';
import '@fontsource-variable/fraunces/wght-italic.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './styles/tokens.css';
import './styles/components.css';
import './styles/screens.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Outlet, RouterProvider, useRouteError } from 'react-router';
import { DialogHost } from './components/dialog';
import { Page, Shell } from './components/shell';
import { Button, Empty } from './components/ui';
import { applyTheme, handleBackButton, native } from './lib/native';
import { DataProvider } from './lib/store';
import Builder from './screens/Builder';
import Calendar from './screens/Calendar';
import Insights from './screens/Insights';
import Laundry from './screens/Laundry';
import Look from './screens/Look';
import More from './screens/More';
import Outfits from './screens/Outfits';
import Piece from './screens/Piece';
import PieceEdit from './screens/PieceEdit';
import Settings from './screens/Settings';
import Today from './screens/Today';
import Trip from './screens/Trip';
import Trips from './screens/Trips';
import Wardrobe from './screens/Wardrobe';

const theme = () => { try { return localStorage.getItem('theme') as 'light' | 'dark' | 'system' | null ?? 'system'; } catch { return 'system'; } };
applyTheme(theme());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(theme()));
handleBackButton();
// The Android app already carries its files, so only the website needs the offline copy.
if (!native && import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js');

function Oops() {
  console.error(useRouteError());
  return <div className="oops"><Empty icon="info" title="Something went wrong" action={<Button onClick={() => location.assign('/')}>Start again</Button>}>Your wardrobe is safe on this device.</Empty></div>;
}
const Lost = () => <Page slug="lost" title="Not found"><Empty icon="search" title="There’s nothing here" action={<Button to="/">Go to today</Button>}>The link may be old or mistyped.</Empty></Page>;

const router = createBrowserRouter([{
  element: <DataProvider loading={<div className="boot" />}><DialogHost><Outlet /></DialogHost></DataProvider>, errorElement: <Oops />,
  children: [{ element: <Shell />, errorElement: <Oops />, children: [
    { path: '/', element: <Today /> }, { path: '/wardrobe', element: <Wardrobe /> }, { path: '/wardrobe/new', element: <PieceEdit /> }, { path: '/wardrobe/:id', element: <Piece /> }, { path: '/wardrobe/:id/edit', element: <PieceEdit /> },
    { path: '/outfits', element: <Outfits /> }, { path: '/outfits/new', element: <Builder /> }, { path: '/outfits/:id', element: <Look /> }, { path: '/outfits/:id/edit', element: <Builder /> },
    { path: '/calendar', element: <Calendar /> }, { path: '/laundry', element: <Laundry /> }, { path: '/insights', element: <Insights /> }, { path: '/trips', element: <Trips /> }, { path: '/trips/:id', element: <Trip /> },
    { path: '/more', element: <More /> }, { path: '/settings', element: <Settings /> }, { path: '*', element: <Lost /> },
  ] }],
}]);

createRoot(document.getElementById('root')!).render(<StrictMode><RouterProvider router={router} /></StrictMode>);
